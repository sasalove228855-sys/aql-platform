import { apiRequest } from '../api.js?v=3';
import { state, hydrateSession } from '../state.js?v=3';
import { esc, roleLabel, roleBadgeHtml, formatDate, renderLoading, showToast } from '../ui.js?v=3';

export async function renderAccountView(container, onUpdated) {
  if (!state.user) {
    window.location.hash = '#/auth';
    return;
  }

  container.innerHTML = renderLoading('جاري تحميل إعدادات أمان الحساب...');
  await hydrateSession();

  const u = state.user;
  const devices = state.devices || [];

  container.innerHTML = `
    <section class="portal-header">
      <div class="container portal-header-inner">
        <div>
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
            ${roleBadgeHtml(u.role)}
            <span class="badge badge--neutral">أمان الحساب وكلمة المرور</span>
          </div>
          <h1 style="font-size:1.65rem;">${esc(u.full_name)}</h1>
          <p style="color:var(--ink-secondary);font-size:0.92rem;margin-top:4px;">
            ${esc(roleLabel(u.role))} • <span class="mono">${esc(u.email)}</span> ${u.phone ? `• <span class="mono">${esc(u.phone)}</span>` : ''}
          </p>
        </div>
        <a href="${u.role === 'admin' ? '#/admin' : u.role === 'instructor' ? '#/instructor' : '#/student'}" class="btn btn--secondary">العودة إلى لوحتي</a>
      </div>
    </section>

    <div class="container">
      ${
        u.using_default_password
          ? `
            <div class="security-banner">
              <div>
                <strong style="display:block;font-family:var(--font-display);">يُوصى بتغيير كلمة المرور الافتراضية فوراً</strong>
                <span style="font-size:0.86rem;">استخدم كلمة مرور قوية لا تقل عن ٨ أحرف لحماية حسابك على منصة عقل.</span>
              </div>
            </div>
          `
          : ''
      }

      <div class="auth-layout">
        <div class="card card-pad">
          <h2 style="font-size:1.25rem;margin-bottom:6px;">تغيير كلمة المرور</h2>
          <p style="font-size:0.88rem;color:var(--ink-secondary);margin-bottom:20px;">
            متاح لجميع حسابات الأدمن والمحاضرين والطلبة. عند تغيير كلمة المرور يتم إنهاء جميع الجلسات المفتوحة الأخرى تلقائياً.
          </p>

          <form id="account-change-password-form" class="form-grid">
            <div class="field">
              <label for="acc-cur-pass">كلمة المرور الحالية</label>
              <input class="input" id="acc-cur-pass" name="current_password" type="password" autocomplete="current-password" required placeholder="أدخل كلمة المرور الحالية" />
            </div>

            <div class="field">
              <label for="acc-new-pass">كلمة المرور الجديدة</label>
              <input class="input" id="acc-new-pass" name="new_password" type="password" autocomplete="new-password" minlength="8" required placeholder="٨ أحرف على الأقل (أحرف وأرقام)" />
            </div>

            <div class="field">
              <label for="acc-confirm-pass">تأكيد كلمة المرور الجديدة</label>
              <input class="input" id="acc-confirm-pass" name="confirm_password" type="password" autocomplete="new-password" minlength="8" required placeholder="أعد كتابة كلمة المرور الجديدة" />
            </div>

            <button type="submit" class="btn btn--primary btn--lg" id="acc-pass-submit">حفظ كلمة المرور الجديدة</button>
          </form>
        </div>

        <aside class="card card-pad">
          <h2 style="font-size:1.2rem;margin-bottom:8px;">حالة الجلسة والأجهزة المرتبطة</h2>
          <p style="font-size:0.86rem;color:var(--ink-secondary);margin-bottom:16px;">
            ${
              u.role === 'student'
                ? 'حساب الطالب محمي بسياسة الجلسة الواحدة النشطة (Single Active Session) وربط الجهاز لمنع مشاركة الحساب.'
                : 'جميع جلسات حسابك مسجلة ومراقبة ويمكن إنهاؤها فوراً عند تغيير كلمة المرور أو تسجيل الخروج.'
            }
          </p>

          ${
            devices.length
              ? `
                <div style="display:grid;gap:10px;margin-bottom:16px;">
                  ${devices
                    .map(
                      (d) => `
                      <div style="padding:12px 14px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border-subtle);">
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                          <strong style="font-size:0.9rem;">${esc(d.device_label || 'جهاز معتمد')}</strong>
                          <span class="badge badge--success">مرتبط</span>
                        </div>
                        <div class="field-hint" style="margin-top:4px;">
                          آخر نشاط: ${formatDate(d.last_seen_at)} ${d.ip_address ? `• IP: <span class="mono">${esc(d.ip_address)}</span>` : ''}
                        </div>
                      </div>
                    `
                    )
                    .join('')}
                </div>
              `
              : `
                <div class="security-notice" style="margin-top:0;">
                  لا توجد أجهزة مقيدة مسجلة لهذا الحساب حالياً.
                </div>
              `
          }

          <div class="security-notice">
            <strong>نصيحة أمنية:</strong> لا تشارك بيانات الدخول الخاصة بك مع أي شخص؛ العلامة المائية المتحركة فوق المحاضرات تحمل اسمك ورقم موبايلك وبريدك الإلكتروني.
          </div>
        </aside>
      </div>
    </div>
  `;

  container.querySelector('#account-change-password-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const current_password = String(fd.get('current_password') || '');
    const new_password = String(fd.get('new_password') || '');
    const confirm_password = String(fd.get('confirm_password') || '');

    if (new_password.length < 8) {
      showToast('كلمة المرور الجديدة يجب أن تكون ٨ أحرف على الأقل', 'error');
      return;
    }
    if (new_password !== confirm_password) {
      showToast('كلمتا المرور الجديدتان غير متطابقتين', 'error');
      return;
    }
    if (new_password === current_password) {
      showToast('يرجى اختيار كلمة مرور جديدة مختلفة عن الحالية', 'error');
      return;
    }

    const btn = container.querySelector('#acc-pass-submit');
    btn.disabled = true;
    try {
      const res = await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: { current_password, new_password },
      });
      state.user.using_default_password = false;
      showToast(res.message, 'success');
      form.reset();
      if (typeof onUpdated === 'function') onUpdated();
      renderAccountView(container, onUpdated);
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}
