import { apiRequest } from '../api.js';
import { ACADEMIC_YEARS, DEPARTMENTS, setSession, getHomeRouteForRole } from '../state.js';
import { esc, showToast } from '../ui.js';

const DEMO_ACCOUNTS = [
  {
    role: 'مدير النظام (أدمن)',
    badgeClass: 'badge--gold',
    name: 'أ. محمود الشريف',
    email: 'admin@aql.edu.eg',
    pass: 'Admin@123',
    desc: 'مراجعة وتأكيد إيصالات فودافون كاش وإنستا باي وإدارة المستخدمين والإعدادات',
  },
  {
    role: 'محاضر جامعي',
    badgeClass: 'badge--emerald',
    name: 'د. كريم عبد الرحمن',
    email: 'dr.karim@aql.edu.eg',
    pass: 'Teacher@123',
    desc: 'إنشاء المقررات، إضافة المحاضرات والاختبارات، ومتابعة الطلاب المسجلين',
  },
  {
    role: 'طالب كلية الأعمال',
    badgeClass: 'badge--neutral',
    name: 'أحمد طارق محمود',
    email: 'student@aql.edu.eg',
    pass: 'Student@123',
    desc: 'مشاهدة المحاضرات، حل الاختبارات، والدفع عبر فودافون كاش وإنستا باي',
  },
];

export function renderAuthView(container, onAuthSuccess) {
  let mode = 'login';

  const draw = () => {
    container.innerHTML = `
      <section class="auth-wrap">
        <div class="container">
          <div class="auth-layout">
            <div class="card card-pad">
              <div class="tabs" style="margin-bottom:20px;">
                <button type="button" class="tab-btn ${mode === 'login' ? 'is-active' : ''}" id="auth-tab-login">تسجيل الدخول</button>
                <button type="button" class="tab-btn ${mode === 'register' ? 'is-active' : ''}" id="auth-tab-register">حساب طالب جديد</button>
              </div>

              ${
                mode === 'login'
                  ? `
                    <h1 style="font-size:1.5rem;margin-bottom:6px;">مرحباً بعودتك إلى منصة عقل</h1>
                    <p style="color:var(--ink-secondary);font-size:0.92rem;margin-bottom:20px;">
                      سجّل دخولك بحساب الطالب أو المحاضر أو الأدمن للمتابعة.
                    </p>
                    <form id="login-form" class="form-grid">
                      <div class="field">
                        <label for="login-email">البريد الإلكتروني</label>
                        <input class="input mono" id="login-email" name="email" type="email" required placeholder="name@aql.edu.eg" />
                      </div>
                      <div class="field">
                        <label for="login-password">كلمة المرور</label>
                        <input class="input" id="login-password" name="password" type="password" required placeholder="••••••••" />
                      </div>
                      <button type="submit" class="btn btn--primary btn--lg btn--full" id="login-submit-btn">دخول إلى المنصة</button>
                    </form>
                  `
                  : `
                    <h1 style="font-size:1.5rem;margin-bottom:6px;">انضم لطلبة كلية الأعمال</h1>
                    <p style="color:var(--ink-secondary);font-size:0.92rem;margin-bottom:20px;">
                      أنشئ حسابك الدراسي خلال ثوانٍ واختر فرقتك وقسمك للوصول للمقررات.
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
                        <input class="input" id="reg-pass" name="password" type="password" minlength="6" required placeholder="٦ أحرف على الأقل" />
                      </div>
                      <button type="submit" class="btn btn--primary btn--lg btn--full" id="register-submit-btn">إنشاء حساب الطالب</button>
                    </form>
                  `
              }
            </div>

            <aside class="demo-accounts-box">
              <span class="badge badge--emerald" style="margin-bottom:10px;">دخول سريع للتجربة</span>
              <h2 style="font-size:1.22rem;margin-bottom:6px;">جرّب الصلاحيات الثلاث مباشرة</h2>
              <p style="font-size:0.88rem;color:var(--ink-secondary);">
                اضغط على أي حساب من القائمة أدناه لتسجيل الدخول الفوري وتجربة لوحة الأدمن، المحاضر، أو الطالب مع مدفوعات فودافون كاش وإنستا باي.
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
        showToast('تم إنشاء حسابك بنجاح، أهلاً بك في منصة عقل!', 'success');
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
