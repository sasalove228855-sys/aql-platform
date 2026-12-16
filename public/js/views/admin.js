import { apiRequest } from '../api.js?v=3';
import { ACADEMIC_YEARS, DEPARTMENTS, state } from '../state.js?v=3';
import {
  esc,
  formatEGP,
  formatDate,
  roleBadgeHtml,
  paymentMethodBadge,
  paymentStatusBadge,
  openModal,
  openReceiptLightbox,
  renderLoading,
  showToast,
  copyToClipboard,
} from '../ui.js?v=3';

const SECURITY_EVENT_LABELS = {
  login_success: ['دخول ناجح', 'badge--success'],
  login_failed: ['محاولة دخول فاشلة', 'badge--danger'],
  login_suspended: ['دخول لحساب موقوف', 'badge--danger'],
  device_registered: ['ربط جهاز جديد', 'badge--emerald'],
  device_blocked: ['منع دخول من جهاز غير مصرح', 'badge--danger'],
  single_session_enforced: ['إنهاء جلسة سابقة (جلسة واحدة فقط)', 'badge--gold'],
  devices_reset: ['فك ارتباط الأجهزة', 'badge--gold'],
  password_changed: ['تغيير كلمة المرور', 'badge--emerald'],
  payment_approved: ['اعتماد دفع', 'badge--success'],
  payment_rejected: ['رفض دفع', 'badge--warn'],
  bundle_created: ['إنشاء باقة مخفّضة', 'badge--gold'],
  bundle_deleted: ['حذف باقة', 'badge--warn'],
  codes_generated: ['توليد أكواد تفعيل', 'badge--emerald'],
  code_cancelled: ['إلغاء كود تفعيل', 'badge--warn'],
  code_redeemed: ['تفعيل بكود سريع', 'badge--success'],
  register_success: ['تسجيل طالب جديد', 'badge--neutral'],
  user_created: ['إنشاء حساب', 'badge--neutral'],
  user_suspended: ['إيقاف حساب', 'badge--danger'],
  user_activated: ['تفعيل حساب', 'badge--success'],
  settings_updated: ['تحديث الإعدادات', 'badge--gold'],
  logout: ['تسجيل خروج', 'badge--neutral'],
};

export async function renderAdminView(container, onSettingsChanged) {
  if (!state.user || state.user.role !== 'admin') {
    showToast('هذه اللوحة مخصصة لمدير النظام (الأدمن) فقط', 'error');
    window.location.hash = '#/';
    return;
  }

  let activeTab = 'payments'; // 'payments' | 'bundles' | 'codes' | 'users' | 'courses' | 'notifications' | 'security' | 'settings'
  let payStatusFilter = 'all';
  let payMethodFilter = 'all';
  let userRoleFilter = 'all';
  let codeStatusFilter = 'all';
  let codeSearchQuery = '';

  let stats = {};
  let settings = {};
  let payments = [];
  let bundles = [];
  let activationCodes = [];
  let codesSummary = { totalCount: 0, unusedCount: 0, usedCount: 0, cancelledCount: 0 };
  let users = [];
  let courses = [];
  let securityLogs = [];
  let securitySummary = {};
  let notifyConfig = {};
  let notifyLogs = [];
  let notifySummary = {};

  container.innerHTML = renderLoading('جاري تحميل لوحة إدارة منصة عقل...');

  const loadAll = async () => {
    const payParams = new URLSearchParams();
    if (payStatusFilter !== 'all') payParams.set('status', payStatusFilter);
    if (payMethodFilter !== 'all') payParams.set('method', payMethodFilter);

    const userParams = new URLSearchParams();
    if (userRoleFilter !== 'all') userParams.set('role', userRoleFilter);

    const codeParams = new URLSearchParams();
    if (codeStatusFilter !== 'all') codeParams.set('status', codeStatusFilter);
    if (codeSearchQuery.trim()) codeParams.set('q', codeSearchQuery.trim());

    const [dashRes, payRes, bundlesRes, codesRes, usersRes, coursesRes, secRes, notifRes] =
      await Promise.all([
        apiRequest('/api/admin/dashboard'),
        apiRequest(`/api/admin/payments?${payParams.toString()}`),
        apiRequest('/api/admin/bundles'),
        apiRequest(`/api/admin/activation-codes?${codeParams.toString()}`),
        apiRequest(`/api/admin/users?${userParams.toString()}`),
        apiRequest('/api/admin/courses'),
        apiRequest('/api/admin/security-logs'),
        apiRequest('/api/admin/notifications'),
      ]);

    stats = dashRes.stats || {};
    settings = dashRes.settings || {};
    state.settings = settings;
    payments = payRes.payments || [];
    bundles = bundlesRes.bundles || [];
    activationCodes = codesRes.codes || [];
    codesSummary = codesRes.summary || { totalCount: 0, unusedCount: 0, usedCount: 0, cancelledCount: 0 };
    users = usersRes.users || [];
    courses = coursesRes.courses || [];
    securityLogs = secRes.logs || [];
    securitySummary = secRes.summary || {};
    notifyConfig = notifRes.config || {};
    notifyLogs = notifRes.logs || [];
    notifySummary = notifRes.summary || {};
  };

  try {
    await loadAll();
  } catch (err) {
    container.innerHTML = `<div class="container section"><div class="empty-state"><h3>تعذر تحميل لوحة الأدمن</h3><p>${esc(err.message)}</p></div></div>`;
    return;
  }

  const openRejectModal = (payment) => {
    openModal({
      title: `رفض طلب الدفع #${payment.id} — ${payment.student_name}`,
      contentHtml: `
        <p style="font-size:0.9rem;color:var(--ink-secondary);margin-bottom:14px;">
          اكتب سبب الرفض بوضوح ليظهر للطالب في بوابته حتى يتمكن من تصحيح الإيصال وإعادة الإرسال.
        </p>
        <form id="reject-payment-form" class="form-grid">
          <div class="field">
            <label for="reject-reason">سبب الرفض</label>
            <textarea class="textarea" id="reject-reason" name="admin_note" required placeholder="مثال: المبلغ المحوّل لا يطابق سعر المقرر أو صورة الإيصال غير واضحة"></textarea>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="btn btn--secondary" id="reject-cancel">إلغاء</button>
            <button type="submit" class="btn btn--danger">تأكيد الرفض</button>
          </div>
        </form>
      `,
      onMount(body, close) {
        body.querySelector('#reject-cancel')?.addEventListener('click', close);
        body.querySelector('#reject-payment-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const reason = new FormData(e.currentTarget).get('admin_note');
          try {
            const res = await apiRequest(`/api/admin/payments/${payment.id}/review`, {
              method: 'POST',
              body: { action: 'reject', admin_note: reason },
            });
            showToast(res.message, 'success');
            close();
            await loadAll();
            draw();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  };

  const openCreateUserModal = () => {
    openModal({
      title: 'إنشاء حساب جديد (محاضر / أدمن / طالب)',
      contentHtml: `
        <form id="admin-create-user-form" class="form-grid">
          <div class="field">
            <label for="u-role">نوع الحساب</label>
            <select class="select" id="u-role" name="role">
              <option value="instructor">محاضر جامعي (Instructor)</option>
              <option value="admin">مدير نظام (Admin)</option>
              <option value="student">طالب (Student)</option>
            </select>
          </div>
          <div class="field">
            <label for="u-name">الاسم الكامل</label>
            <input class="input" id="u-name" name="full_name" required placeholder="مثال: د. طارق المنياوي" />
          </div>
          <div class="form-grid form-grid--2">
            <div class="field">
              <label for="u-email">البريد الإلكتروني</label>
              <input class="input mono" id="u-email" name="email" type="email" required placeholder="dr.tarek@aql.edu.eg" />
            </div>
            <div class="field">
              <label for="u-phone">رقم الهاتف</label>
              <input class="input mono" id="u-phone" name="phone" placeholder="010XXXXXXXX" />
            </div>
          </div>
          <div class="form-grid form-grid--2">
            <div class="field">
              <label for="u-dept">القسم / التخصص</label>
              <select class="select" id="u-dept" name="department">
                ${DEPARTMENTS.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="u-year">الفرقة (للطلاب)</label>
              <select class="select" id="u-year" name="academic_year">
                <option value="">غير محدد</option>
                ${ACADEMIC_YEARS.map((y) => `<option value="${esc(y)}">${esc(y)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="field">
            <label for="u-pass">كلمة المرور (٨ أحرف على الأقل)</label>
            <input class="input" id="u-pass" name="password" type="password" minlength="8" required placeholder="٨ أحرف على الأقل" />
          </div>
          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="btn btn--secondary" id="u-cancel">إلغاء</button>
            <button type="submit" class="btn btn--primary">إنشاء الحساب</button>
          </div>
        </form>
      `,
      onMount(body, close) {
        body.querySelector('#u-cancel')?.addEventListener('click', close);
        body.querySelector('#admin-create-user-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          try {
            const res = await apiRequest('/api/admin/users', {
              method: 'POST',
              body: Object.fromEntries(fd.entries()),
            });
            showToast(res.message, 'success');
            close();
            await loadAll();
            draw();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  };

  const openBundleModal = (existing = null) => {
    const isEdit = Boolean(existing);
    const selectedSet = new Set(existing?.course_ids || []);

    openModal({
      title: isEdit ? `تعديل الباقة — ${existing.title}` : 'إنشاء باقة مقررات مخفّضة جديدة',
      large: true,
      contentHtml: `
        <form id="bundle-crud-form" class="form-grid">
          <div class="form-grid form-grid--2">
            <div class="field">
              <label for="b-title">اسم الباقة أو العرض</label>
              <input class="input" id="b-title" name="title" required value="${esc(existing?.title || '')}" placeholder="مثال: باقة معادلة كلية الأعمال الكاملة (4 مواد)" />
            </div>
            <div class="field">
              <label for="b-cat">القسم / الفرقة المستهدفة</label>
              <select class="select" id="b-cat" name="category">
                ${ACADEMIC_YEARS.map(
                  (y) =>
                    `<option value="${esc(y)}" ${existing?.category === y ? 'selected' : ''}>${esc(y)}</option>`
                ).join('')}
              </select>
            </div>
          </div>

          <div class="field">
            <label for="b-desc">وصف الباقة ومميزاتها</label>
            <textarea class="textarea" id="b-desc" name="description" style="min-height:70px;" placeholder="اشرح ما يحصل عليه الطالب عند الاشتراك في هذه الباقة...">${esc(existing?.description || '')}</textarea>
          </div>

          <div class="field">
            <label>اختر المقررات المشمولة داخل الباقة (مقرر واحد أو أكثر)</label>
            <div class="course-check-grid" id="b-courses-grid">
              ${courses
                .map(
                  (c) => `
                  <label class="course-check-item">
                    <input
                      type="checkbox"
                      name="course_ids"
                      value="${c.id}"
                      data-cprice="${Number(c.price_egp) || 0}"
                      ${selectedSet.has(c.id) ? 'checked' : ''}
                      style="margin-top:3px;"
                    />
                    <div>
                      <strong style="display:block;">${esc(c.title)}</strong>
                      <small style="color:var(--ink-muted);">${esc(c.academic_year)} • <span class="mono">${esc(c.code)}</span> • ${formatEGP(c.price_egp)}</small>
                    </div>
                  </label>
                `
                )
                .join('')}
            </div>
          </div>

          <div class="form-grid form-grid--2">
            <div class="field">
              <label for="b-orig">السعر الأصلي قبل الخصم (ج.م)</label>
              <input class="input num" id="b-orig" name="original_price" type="number" min="0" required value="${esc(existing?.original_price ?? 0)}" />
              <span class="field-hint" id="b-sum-hint">يُحسب تلقائياً من مجموع أسعار المقررات المختارة</span>
            </div>
            <div class="field">
              <label for="b-price">سعر الباقة المخفّض للطالب (ج.م)</label>
              <input class="input num" id="b-price" name="price" type="number" min="0" required value="${esc(existing?.price ?? 0)}" />
              <span class="field-hint" id="b-savings-hint" style="color:var(--status-success);font-weight:700;"></span>
            </div>
          </div>

          <label style="display:flex;align-items:center;gap:8px;font-weight:700;cursor:pointer;">
            <input type="checkbox" name="is_active" ${!isEdit || existing?.is_active ? 'checked' : ''} />
            تفعيل وإظهار الباقة للطلاب في واجهة المنصة
          </label>

          <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px;">
            <button type="button" class="btn btn--secondary" id="b-cancel">إلغاء</button>
            <button type="submit" class="btn btn--primary" id="b-save-btn">${isEdit ? 'حفظ تعديلات الباقة' : 'إنشاء ونشر الباقة'}</button>
          </div>
        </form>
      `,
      onMount(body, close) {
        body.querySelector('#b-cancel')?.addEventListener('click', close);
        const origInput = body.querySelector('#b-orig');
        const priceInput = body.querySelector('#b-price');
        const savingsHint = body.querySelector('#b-savings-hint');
        const sumHint = body.querySelector('#b-sum-hint');
        const checkboxes = [...body.querySelectorAll('input[name="course_ids"]')];

        const updatePricingPreview = (autoFillOrig = false) => {
          const checked = checkboxes.filter((cb) => cb.checked);
          const sum = checked.reduce((acc, cb) => acc + (Number(cb.dataset.cprice) || 0), 0);
          sumHint.textContent = `مجموع أسعار الـ ${checked.length} مقررات المختارة: ${formatEGP(sum)}`;
          if (autoFillOrig) {
            origInput.value = sum;
            if (!isEdit && (!Number(priceInput.value) || Number(priceInput.value) >= sum)) {
              priceInput.value = Math.round(sum * 0.75);
            }
          }
          const orig = Number(origInput.value) || 0;
          const disc = Number(priceInput.value) || 0;
          if (orig > disc && orig > 0) {
            const pct = Math.round(((orig - disc) / orig) * 100);
            savingsHint.textContent = `نسبة توفير الطالب: ${pct}% (خصم ${formatEGP(orig - disc)})`;
          } else {
            savingsHint.textContent = '';
          }
        };

        checkboxes.forEach((cb) => cb.addEventListener('change', () => updatePricingPreview(true)));
        origInput.addEventListener('input', () => updatePricingPreview(false));
        priceInput.addEventListener('input', () => updatePricingPreview(false));
        updatePricingPreview(false);

        body.querySelector('#bundle-crud-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const selectedIds = checkboxes.filter((cb) => cb.checked).map((cb) => Number(cb.value));
          if (!selectedIds.length) {
            showToast('يرجى اختيار مقرر واحد على الأقل داخل الباقة', 'error');
            return;
          }
          const fd = new FormData(form);
          const payload = {
            title: fd.get('title'),
            category: fd.get('category'),
            description: fd.get('description'),
            original_price: Number(fd.get('original_price')) || 0,
            price: Number(fd.get('price')) || 0,
            is_active: form.querySelector('[name="is_active"]').checked,
            course_ids: selectedIds,
          };

          const saveBtn = body.querySelector('#b-save-btn');
          saveBtn.disabled = true;
          try {
            const res = await apiRequest(
              isEdit ? `/api/admin/bundles/${existing.id}` : '/api/admin/bundles',
              {
                method: isEdit ? 'PUT' : 'POST',
                body: payload,
              }
            );
            showToast(res.message, 'success');
            close();
            await loadAll();
            draw();
          } catch (err) {
            showToast(err.message, 'error');
            saveBtn.disabled = false;
          }
        });
      },
    });
  };

  const draw = () => {
    container.innerHTML = `
      <section class="portal-header">
        <div class="container portal-header-inner">
          <div>
            <span class="badge badge--gold" style="margin-bottom:8px;">لوحة مدير النظام — أدمن منصة عقل</span>
            <h1 style="font-size:1.65rem;">الإدارة المالية والباقات وأكواد التفعيل</h1>
            <p style="color:var(--ink-secondary);font-size:0.92rem;margin-top:4px;">
              اعتماد إيصالات فودافون كاش وإنستا باي، إدارة الباقات المخفّضة وأكواد التفعيل السريعة، ومراقبة الأجهزة.
            </p>
          </div>
          <div class="actions-row">
            <button type="button" class="btn btn--primary" id="admin-add-user-btn">+ إضافة محاضر / مستخدم</button>
            <a href="#/instructor" class="btn btn--secondary">استوديو المقررات</a>
          </div>
        </div>
      </section>

      <div class="container">
        ${
          state.user.using_default_password
            ? `
              <div class="security-banner">
                <div>
                  <strong style="display:block;font-family:var(--font-display);">تنبيه أمني هام قبل الإطلاق الحقيقي</strong>
                  <span style="font-size:0.86rem;">حساب الأدمن لا يزال يستخدم كلمة المرور الافتراضية. يُرجى تغييرها فوراً لحماية المنصة.</span>
                </div>
                <button type="button" class="btn btn--primary btn--sm" id="banner-goto-settings">تغيير كلمة المرور الآن</button>
              </div>
            `
            : ''
        }

        <div class="kpi-grid num">
          <div class="kpi-card">
            <div class="kpi-label">إجمالي الإيرادات المعتمدة</div>
            <div class="kpi-value" style="color:var(--brand-emerald);">${formatEGP(stats.totalRevenue)}</div>
            <div class="kpi-sub">فودافون كاش: ${formatEGP(stats.vodafoneRevenue)} • إنستا باي: ${formatEGP(stats.instapayRevenue)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">إيصالات بانتظار المراجعة</div>
            <div class="kpi-value" style="color:${stats.pendingPayments ? 'var(--status-warn)' : 'var(--status-success)'};">${stats.pendingPayments || 0}</div>
            <div class="kpi-sub">مقبول: ${stats.approvedPayments || 0} • مرفوض: ${stats.rejectedPayments || 0}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">الباقات وأكواد التفعيل</div>
            <div class="kpi-value">${bundles.length} باقات</div>
            <div class="kpi-sub">${codesSummary.unusedCount || 0} كود متاح • ${codesSummary.usedCount || 0} كود مستخدم</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">المجتمع وحماية الأجهزة</div>
            <div class="kpi-value">${(stats.studentsCount || 0) + (stats.instructorsCount || 0)}</div>
            <div class="kpi-sub">${stats.studentsCount || 0} طالب • ${securitySummary.boundDevices || 0} جهاز مرتبط</div>
          </div>
        </div>

        <div class="tabs">
          <button type="button" class="tab-btn ${activeTab === 'payments' ? 'is-active' : ''}" data-atab="payments">
            المدفوعات والإيصالات <span class="tab-count">${stats.pendingPayments || 0} معلق</span>
          </button>
          <button type="button" class="tab-btn ${activeTab === 'bundles' ? 'is-active' : ''}" data-atab="bundles">
            الباقات والعروض <span class="tab-count">${bundles.length}</span>
          </button>
          <button type="button" class="tab-btn ${activeTab === 'codes' ? 'is-active' : ''}" data-atab="codes">
            أكواد التفعيل <span class="tab-count">${codesSummary.unusedCount || 0} متاح</span>
          </button>
          <button type="button" class="tab-btn ${activeTab === 'users' ? 'is-active' : ''}" data-atab="users">
            المستخدمون والأجهزة <span class="tab-count">${users.length}</span>
          </button>
          <button type="button" class="tab-btn ${activeTab === 'courses' ? 'is-active' : ''}" data-atab="courses">
            المقررات والتفعيل اليدوي <span class="tab-count">${courses.length}</span>
          </button>
          <button type="button" class="tab-btn ${activeTab === 'notifications' ? 'is-active' : ''}" data-atab="notifications">
            الإشعارات الفورية <span class="tab-count">${notifySummary.sentCount || 0}</span>
          </button>
          <button type="button" class="tab-btn ${activeTab === 'security' ? 'is-active' : ''}" data-atab="security">
            الأمان وسجل الدخول <span class="tab-count">${securityLogs.length}</span>
          </button>
          <button type="button" class="tab-btn ${activeTab === 'settings' ? 'is-active' : ''}" data-atab="settings">
            إعدادات الدفع والحماية
          </button>
        </div>

        <div id="admin-tab-panel"></div>
      </div>
    `;

    container.querySelector('#admin-add-user-btn')?.addEventListener('click', openCreateUserModal);
    container.querySelector('#banner-goto-settings')?.addEventListener('click', () => {
      activeTab = 'settings';
      draw();
    });
    container.querySelectorAll('[data-atab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.atab;
        draw();
      });
    });

    const panel = container.querySelector('#admin-tab-panel');
    if (activeTab === 'payments') renderPaymentsPanel(panel);
    else if (activeTab === 'bundles') renderBundlesPanel(panel);
    else if (activeTab === 'codes') renderActivationCodesPanel(panel);
    else if (activeTab === 'users') renderUsersPanel(panel);
    else if (activeTab === 'courses') renderCoursesPanel(panel);
    else if (activeTab === 'notifications') renderNotificationsPanel(panel);
    else if (activeTab === 'security') renderSecurityPanel(panel);
    else renderSettingsPanel(panel);
  };

  const renderBundlesPanel = (panel) => {
    panel.innerHTML = `
      <div class="section-head" style="margin-bottom:16px;">
        <div>
          <h3 style="font-size:1.18rem;">إدارة الباقات والعروض المخفّضة (${bundles.length})</h3>
          <p class="field-hint">أنشئ باقات تجمع أكثر من مقرر بسعر مخفّض؛ عند موافقة الأدمن على إيصال الباقة أو استخدام كودها تُفعّل كل موادها للطالب تلقائياً.</p>
        </div>
        <button type="button" class="btn btn--primary" id="new-bundle-btn">+ إنشاء باقة مخفّضة</button>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>اسم الباقة والقسم</th>
              <th>المقررات المشمولة</th>
              <th>السعر والخصم</th>
              <th>الحالة</th>
              <th>الإجراءات</th>
            </tr>
          </thead>
          <tbody>
            ${
              !bundles.length
                ? `<tr><td colspan="5" style="text-align:center;color:var(--ink-muted);padding:32px;">لا توجد باقات مضافة بعد — اضغط «+ إنشاء باقة مخفّضة» لإضافة أول عرض.</td></tr>`
                : bundles
                    .map(
                      (b) => `
                      <tr>
                        <td>
                          <strong style="display:block;font-family:var(--font-display);">${esc(b.title)}</strong>
                          <span class="badge badge--gold" style="margin-top:4px;">${esc(b.category)}</span>
                          ${b.description ? `<small style="display:block;color:var(--ink-secondary);margin-top:4px;max-width:280px;">${esc(b.description)}</small>` : ''}
                        </td>
                        <td>
                          <div style="display:flex;flex-wrap:wrap;gap:5px;max-width:340px;">
                            ${(b.courses || [])
                              .map(
                                (c) =>
                                  `<span class="badge badge--neutral">${esc(c.title)} (<span class="mono">${esc(c.code)}</span>)</span>`
                              )
                              .join('')}
                          </div>
                        </td>
                        <td class="num">
                          ${
                            b.original_price > b.price
                              ? `<div class="price-old">${formatEGP(b.original_price)}</div>`
                              : ''
                          }
                          <strong style="color:var(--brand-emerald);font-size:1rem;">${formatEGP(b.price)}</strong>
                          ${
                            b.savings_percent > 0
                              ? `<div><span class="badge badge--success">خصم ${b.savings_percent}%</span></div>`
                              : ''
                          }
                        </td>
                        <td>
                          ${
                            b.is_active
                              ? '<span class="badge badge--success">مفعّلة وظاهرة</span>'
                              : '<span class="badge badge--neutral">مخفية</span>'
                          }
                        </td>
                        <td>
                          <div class="actions-row">
                            <button type="button" class="btn btn--secondary btn--sm" data-edit-bundle="${b.id}">تعديل</button>
                            <button type="button" class="btn btn--ghost btn--sm" data-toggle-bundle="${b.id}" data-active="${b.is_active ? '1' : '0'}">
                              ${b.is_active ? 'إخفاء' : 'تفعيل'}
                            </button>
                            <button type="button" class="btn btn--danger btn--sm" data-del-bundle="${b.id}">حذف</button>
                          </div>
                        </td>
                      </tr>
                    `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    `;

    panel.querySelector('#new-bundle-btn')?.addEventListener('click', () => openBundleModal(null));

    panel.querySelectorAll('[data-edit-bundle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = bundles.find((b) => b.id === Number(btn.dataset.editBundle));
        if (target) openBundleModal(target);
      });
    });

    panel.querySelectorAll('[data-toggle-bundle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.toggleBundle);
        const currentlyActive = btn.dataset.active === '1';
        try {
          const res = await apiRequest(`/api/admin/bundles/${id}`, {
            method: 'PUT',
            body: { is_active: !currentlyActive },
          });
          showToast(res.message, 'success');
          await loadAll();
          draw();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    panel.querySelectorAll('[data-del-bundle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.delBundle);
        if (!confirm('هل أنت متأكد من حذف هذه الباقة؟ (لن يتأثر الطلاب المشتركون مسبقاً في مقرراتها)')) return;
        try {
          const res = await apiRequest(`/api/admin/bundles/${id}`, { method: 'DELETE' });
          showToast(res.message, 'success');
          await loadAll();
          draw();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  };

  const renderActivationCodesPanel = (panel) => {
    const statusBadge = (st) => {
      if (st === 'unused') return '<span class="badge badge--emerald">متاح</span>';
      if (st === 'used') return '<span class="badge badge--success">مستخدم</span>';
      return '<span class="badge badge--danger">ملغي</span>';
    };

    panel.innerHTML = `
      <div class="card card-pad" style="margin-bottom:22px;">
        <h3 style="font-size:1.12rem;margin-bottom:6px;">توليد دفعة أكواد تفعيل سريعة (AQL-XXXX-XXXX)</h3>
        <p class="field-hint" style="margin-bottom:14px;">
          ولّد من ١ إلى ٢٠٠ كود دفعة واحدة بدون حروف متشابهة لتوزيعها على المراكز أو الطلاب وتفعيل المقرر أو الباقة لحظياً.
        </p>
        <form id="generate-codes-form" class="form-grid">
          <div class="form-grid form-grid--2">
            <div class="field">
              <label for="gc-type">ربط الأكواد بـ</label>
              <select class="select" id="gc-type" name="target_type">
                <option value="bundle" ${bundles.length ? 'selected' : ''}>باقة مواد مخفّضة كاملة</option>
                <option value="course" ${!bundles.length ? 'selected' : ''}>مقرر دراسي منفرد</option>
              </select>
            </div>

            <div class="field" id="gc-bundle-wrap" ${bundles.length ? '' : 'hidden'}>
              <label for="gc-bundle">اختر الباقة</label>
              <select class="select" id="gc-bundle" name="bundle_id">
                ${bundles
                  .map(
                    (b) =>
                      `<option value="${b.id}">${esc(b.title)} (${formatEGP(b.price)})</option>`
                  )
                  .join('')}
              </select>
            </div>

            <div class="field" id="gc-course-wrap" ${!bundles.length ? '' : 'hidden'}>
              <label for="gc-course">اختر المقرر الدراسي</label>
              <select class="select" id="gc-course" name="course_id">
                ${courses
                  .map(
                    (c) =>
                      `<option value="${c.id}">${esc(c.title)} — ${esc(c.code)} (${formatEGP(c.price_egp)})</option>`
                  )
                  .join('')}
              </select>
            </div>
          </div>

          <div class="form-grid form-grid--2">
            <div class="field">
              <label for="gc-qty">عدد الأكواد المطلوب توليدها (١ إلى ٢٠٠)</label>
              <input class="input num" id="gc-qty" name="quantity" type="number" min="1" max="200" required value="20" />
            </div>
            <div class="field">
              <label for="gc-batch">اسم الدفعة / السنتر</label>
              <input class="input" id="gc-batch" name="batch_label" required placeholder="مثال: سنتر أكتوبر — دفعة المعادلة" />
            </div>
          </div>

          <div class="form-grid form-grid--2" style="align-items:end;">
            <div class="field">
              <label for="gc-exp">تاريخ انتهاء الصلاحية (اختياري)</label>
              <input class="input mono" id="gc-exp" name="expires_at" type="date" />
            </div>
            <div style="display:flex;justify-content:flex-end;">
              <button type="submit" class="btn btn--primary" id="gc-submit-btn">توليد الأكواد الآن</button>
            </div>
          </div>
        </form>
      </div>

      <div class="filter-bar">
        <div class="filter-row">
          <div class="pill-group">
            ${[
              ['all', `الكل (${codesSummary.totalCount || 0})`],
              ['unused', `متاح (${codesSummary.unusedCount || 0})`],
              ['used', `مستخدم (${codesSummary.usedCount || 0})`],
              ['cancelled', `ملغي (${codesSummary.cancelledCount || 0})`],
            ]
              .map(
                ([val, label]) =>
                  `<button type="button" class="filter-pill ${codeStatusFilter === val ? 'is-active' : ''}" data-cstatus="${val}">${label}</button>`
              )
              .join('')}
          </div>

          <form id="codes-search-form" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <input
              type="search"
              class="input"
              id="codes-search-input"
              style="width:230px;padding:7px 12px;"
              placeholder="ابحث بالكود أو الدفعة أو الطالب..."
              value="${esc(codeSearchQuery)}"
            />
            <button type="submit" class="btn btn--secondary btn--sm">بحث</button>
          </form>

          <div class="actions-row" style="flex-wrap:wrap;">
            <button type="button" class="btn btn--secondary btn--sm" id="copy-unused-codes-btn">نسخ الأكواد المتاحة</button>
            <button type="button" class="btn btn--primary btn--sm" id="export-codes-csv-btn">تصدير Excel (CSV)</button>
          </div>
        </div>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>الكود</th>
              <th>الدفعة</th>
              <th>المقرر / الباقة المرتبطة</th>
              <th>الحالة</th>
              <th>الطالب المستخدم وتاريخ التفعيل</th>
              <th>إجراءات</th>
            </tr>
          </thead>
          <tbody>
            ${
              !activationCodes.length
                ? `<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:32px;">لا توجد أكواد تفعيل مطابقة — استخدم النموذج أعلاه لتوليد دفعة أكواد جديدة.</td></tr>`
                : activationCodes
                    .map(
                      (ac) => `
                      <tr>
                        <td>
                          <strong class="mono" style="font-size:0.92rem;letter-spacing:0.04em;color:var(--brand-emerald);">${esc(ac.code)}</strong>
                        </td>
                        <td>
                          <span style="font-size:0.85rem;font-weight:600;">${esc(ac.batch_label || '—')}</span>
                          ${
                            ac.expires_at
                              ? `<small style="display:block;color:var(--ink-muted);font-size:0.75rem;">ينتهي: ${esc(ac.expires_at)}</small>`
                              : ''
                          }
                        </td>
                        <td>
                          ${
                            ac.bundle_id && ac.bundle_title
                              ? `<span class="badge badge--gold">باقة</span> <strong style="font-size:0.85rem;">${esc(ac.bundle_title)}</strong>`
                              : `<span class="badge badge--neutral">مقرر</span> <strong style="font-size:0.85rem;">${esc(ac.course_title || '—')}</strong>`
                          }
                        </td>
                        <td>${statusBadge(ac.status)}</td>
                        <td style="font-size:0.82rem;">
                          ${
                            ac.status === 'used' && ac.used_by_name
                              ? `
                                <strong>${esc(ac.used_by_name)}</strong>
                                <div class="mono" style="font-size:0.76rem;color:var(--ink-muted);">${esc(ac.used_by_phone || ac.used_by_email || '')}</div>
                                <div style="font-size:0.74rem;color:var(--brand-emerald);">${formatDate(ac.used_at)}</div>
                              `
                              : `<span class="field-hint">أُنشئ: ${formatDate(ac.created_at)}</span>`
                          }
                        </td>
                        <td>
                          <div class="actions-row">
                            <button type="button" class="btn btn--secondary btn--sm" data-copy-code="${esc(ac.code)}">نسخ</button>
                            ${
                              ac.status === 'unused'
                                ? `<button type="button" class="btn btn--danger btn--sm" data-cancel-code="${ac.id}">إلغاء كود</button>`
                                : ''
                            }
                          </div>
                        </td>
                      </tr>
                    `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    `;

    const typeSelect = panel.querySelector('#gc-type');
    const bundleWrap = panel.querySelector('#gc-bundle-wrap');
    const courseWrap = panel.querySelector('#gc-course-wrap');
    typeSelect?.addEventListener('change', () => {
      const isBundle = typeSelect.value === 'bundle';
      bundleWrap.hidden = !isBundle;
      courseWrap.hidden = isBundle;
    });

    panel.querySelector('#generate-codes-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const fd = new FormData(form);
      const tType = fd.get('target_type');
      const submitBtn = panel.querySelector('#gc-submit-btn');
      submitBtn.disabled = true;
      submitBtn.textContent = 'جاري توليد الأكواد...';

      try {
        const res = await apiRequest('/api/admin/activation-codes/generate', {
          method: 'POST',
          body: {
            target_type: tType,
            bundle_id: tType === 'bundle' ? Number(fd.get('bundle_id')) : null,
            course_id: tType === 'course' ? Number(fd.get('course_id')) : null,
            quantity: Number(fd.get('quantity')),
            batch_label: fd.get('batch_label'),
            expires_at: fd.get('expires_at') || null,
          },
        });
        showToast(res.message, 'success');
        codeStatusFilter = 'all';
        await loadAll();
        draw();
      } catch (err) {
        showToast(err.message, 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = 'توليد الأكواد الآن';
      }
    });

    panel.querySelectorAll('[data-cstatus]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        codeStatusFilter = btn.dataset.cstatus;
        await loadAll();
        draw();
      });
    });

    panel.querySelector('#codes-search-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      codeSearchQuery = panel.querySelector('#codes-search-input')?.value || '';
      await loadAll();
      draw();
    });

    panel.querySelectorAll('[data-copy-code]').forEach((btn) => {
      btn.addEventListener('click', () => copyToClipboard(btn.dataset.copyCode, 'تم نسخ الكود'));
    });

    panel.querySelector('#copy-unused-codes-btn')?.addEventListener('click', () => {
      const unusedList = activationCodes.filter((c) => c.status === 'unused').map((c) => c.code);
      if (!unusedList.length) {
        showToast('لا توجد أكواد متاحة حالياً لنسخها', 'error');
        return;
      }
      copyToClipboard(
        unusedList.join('\n'),
        `تم نسخ ${unusedList.length} كود تفعيل متاح إلى الحافظة`
      );
    });

    panel.querySelector('#export-codes-csv-btn')?.addEventListener('click', () => {
      if (!activationCodes.length) {
        showToast('لا توجد أكواد في الجدول لتصديرها', 'error');
        return;
      }
      const csvEsc = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
      const headers = [
        'الكود',
        'الدفعة',
        'النوع',
        'المقرر أو الباقة',
        'الحالة',
        'الطالب المستخدم',
        'هاتف الطالب',
        'تاريخ الاستخدام',
        'تاريخ الانتهاء',
        'تاريخ الإنشاء',
      ];
      const statusAr = { unused: 'متاح', used: 'مستخدم', cancelled: 'ملغي' };
      const rows = activationCodes.map((ac) => [
        ac.code,
        ac.batch_label || '',
        ac.bundle_id ? 'باقة' : 'مقرر',
        ac.bundle_title || ac.course_title || '',
        statusAr[ac.status] || ac.status,
        ac.used_by_name || '',
        ac.used_by_phone || '',
        ac.used_at || '',
        ac.expires_at || '',
        ac.created_at || '',
      ]);
      const csvContent =
        '\uFEFF' + [headers.map(csvEsc).join(','), ...rows.map((r) => r.map(csvEsc).join(','))].join('\r\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aql-activation-codes-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`تم تصدير ${activationCodes.length} كود في ملف Excel (CSV)`, 'success');
    });

    panel.querySelectorAll('[data-cancel-code]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.cancelCode);
        if (!confirm('هل تريد إلغاء صلاحية هذا الكود نهائياً؟')) return;
        try {
          const res = await apiRequest(`/api/admin/activation-codes/${id}/cancel`, {
            method: 'PATCH',
          });
          showToast(res.message, 'success');
          await loadAll();
          draw();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  };

  const renderPaymentsPanel = (panel) => {
    panel.innerHTML = `
      <div class="filter-bar">
        <div class="filter-row">
          <div class="pill-group">
            ${[
              ['all', 'جميع الطلبات'],
              ['pending', 'قيد المراجعة'],
              ['approved', 'المقبولة'],
              ['rejected', 'المرفوضة'],
            ]
              .map(
                ([val, label]) =>
                  `<button type="button" class="filter-pill ${payStatusFilter === val ? 'is-active' : ''}" data-pstatus="${val}">${label}</button>`
              )
              .join('')}
          </div>

          <div class="pill-group">
            ${[
              ['all', 'كل الوسائل'],
              ['vodafone_cash', 'فودافون كاش'],
              ['instapay', 'إنستا باي'],
            ]
              .map(
                ([val, label]) =>
                  `<button type="button" class="filter-pill ${payMethodFilter === val ? 'is-active' : ''}" data-pmethod="${val}">${label}</button>`
              )
              .join('')}
          </div>
        </div>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>الطالب</th>
              <th>المقرر / الباقة والمبلغ</th>
              <th>وسيلة الدفع</th>
              <th>حساب المحوّل والمرجع</th>
              <th>الإيصال</th>
              <th>الحالة</th>
              <th>قرار المراجعة</th>
            </tr>
          </thead>
          <tbody>
            ${
              !payments.length
                ? `<tr><td colspan="7" style="text-align:center;color:var(--ink-muted);padding:32px;">لا توجد طلبات دفع مطابقة للفلاتر المحددة.</td></tr>`
                : payments
                    .map(
                      (p) => `
                      <tr>
                        <td>
                          <strong style="display:block;font-family:var(--font-display);">${esc(p.student_name)}</strong>
                          <small style="color:var(--ink-muted);">${esc(p.student_year || '')} • ${esc(p.student_phone)}</small>
                        </td>
                        <td>
                          ${
                            p.bundle_id && p.bundle_title
                              ? `<span class="badge badge--gold" style="margin-bottom:4px;">باقة (${p.bundle_courses_count || ''} مواد)</span><strong style="display:block;font-size:0.86rem;">${esc(p.bundle_title)}</strong>`
                              : `<strong style="display:block;font-size:0.86rem;">${esc(p.course_title)}</strong>`
                          }
                          <span class="num" style="color:var(--brand-emerald);font-weight:700;">${formatEGP(p.amount_egp)}</span>
                        </td>
                        <td>${paymentMethodBadge(p.method)}</td>
                        <td>
                          <div class="mono" style="font-size:0.8rem;">${esc(p.sender_account)}</div>
                          <div class="mono" style="font-size:0.76rem;color:var(--ink-muted);">Ref: ${esc(p.reference_code)}</div>
                          ${p.notes ? `<small style="color:var(--ink-secondary);display:block;margin-top:3px;">${esc(p.notes)}</small>` : ''}
                        </td>
                        <td>
                          ${
                            p.receipt_url
                              ? `<button type="button" class="receipt-thumb-btn" data-view-receipt="${esc(p.receipt_url)}" data-receipt-title="إيصال ${esc(p.student_name)} — ${esc(p.reference_code)}">معاينة الإيصال</button>`
                              : '—'
                          }
                        </td>
                        <td>
                          ${paymentStatusBadge(p.status)}
                          <div style="font-size:0.74rem;color:var(--ink-muted);margin-top:4px;">${formatDate(p.created_at)}</div>
                        </td>
                        <td>
                          ${(() => {
                            const digits = String(p.student_phone || '').replace(/\D/g, '');
                            const waPhone = digits.startsWith('01') ? `2${digits}` : digits;
                            const itemLabel = p.bundle_title ? `باقة "${p.bundle_title}"` : `مقرر "${p.course_title}"`;
                            const waMsg = encodeURIComponent(
                              `أهلاً ${p.student_name}، بخصوص اشتراكك في ${itemLabel} على منصة عقل (المرجع: ${p.reference_code}).`
                            );
                            const waLink = waPhone
                              ? `<a href="https://wa.me/${waPhone}?text=${waMsg}" target="_blank" rel="noopener" class="btn btn--secondary btn--sm" title="مراسلة الطالب على واتساب">واتساب</a>`
                              : '';
                            if (p.status === 'pending') {
                              return `
                                <div class="actions-row">
                                  <button type="button" class="btn btn--success btn--sm" data-approve-pay="${p.id}">قبول وتفعيل</button>
                                  <button type="button" class="btn btn--danger btn--sm" data-reject-pay="${p.id}">رفض</button>
                                  ${waLink}
                                </div>
                              `;
                            }
                            return `
                              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                                <small style="color:var(--ink-secondary);max-width:170px;">${esc(p.admin_note || 'تمت المراجعة')}</small>
                                ${waLink}
                              </div>
                            `;
                          })()}
                        </td>
                      </tr>
                    `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    `;

    panel.querySelectorAll('[data-pstatus]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        payStatusFilter = btn.dataset.pstatus;
        await loadAll();
        draw();
      });
    });

    panel.querySelectorAll('[data-pmethod]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        payMethodFilter = btn.dataset.pmethod;
        await loadAll();
        draw();
      });
    });

    panel.querySelectorAll('[data-view-receipt]').forEach((btn) => {
      btn.addEventListener('click', () =>
        openReceiptLightbox(btn.dataset.viewReceipt, btn.dataset.receiptTitle)
      );
    });

    panel.querySelectorAll('[data-approve-pay]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const res = await apiRequest(`/api/admin/payments/${btn.dataset.approvePay}/review`, {
            method: 'POST',
            body: { action: 'approve' },
          });
          showToast(res.message, 'success');
          await loadAll();
          draw();
        } catch (err) {
          showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    });

    panel.querySelectorAll('[data-reject-pay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const payment = payments.find((p) => p.id === Number(btn.dataset.rejectPay));
        if (payment) openRejectModal(payment);
      });
    });
  };

  const renderUsersPanel = (panel) => {
    const maxDev = Number(settings.max_student_devices) || 1;
    panel.innerHTML = `
      <div class="filter-bar">
        <div class="pill-group">
          ${[
            ['all', 'الجميع'],
            ['student', 'الطلاب'],
            ['instructor', 'المحاضرون'],
            ['admin', 'الأدمن'],
          ]
            .map(
              ([val, label]) =>
                `<button type="button" class="filter-pill ${userRoleFilter === val ? 'is-active' : ''}" data-urole="${val}">${label}</button>`
            )
            .join('')}
        </div>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>الاسم والبريد</th>
              <th>الدور</th>
              <th>الفرقة / القسم</th>
              <th>الأجهزة المرتبطة</th>
              <th>الحالة</th>
              <th>الإجراءات</th>
            </tr>
          </thead>
          <tbody>
            ${users
              .map(
                (u) => `
                <tr>
                  <td>
                    <strong style="display:block;">${esc(u.full_name)}</strong>
                    <small class="mono" style="color:var(--ink-muted);">${esc(u.email)} • ${esc(u.phone)}</small>
                  </td>
                  <td>${roleBadgeHtml(u.role)}</td>
                  <td>${esc(u.academic_year || '—')} • ${esc(u.department || '—')}</td>
                  <td style="font-size:0.82rem;">
                    ${
                      u.role === 'student'
                        ? `<strong class="num">${u.devices_count || 0}/${maxDev}</strong> ${
                            u.device_labels ? `<div style="color:var(--ink-muted);font-size:0.75rem;">${esc(u.device_labels)}</div>` : ''
                          }`
                        : '<span class="field-hint">غير مقيد</span>'
                    }
                  </td>
                  <td>${u.is_active ? '<span class="badge badge--success">نشط</span>' : '<span class="badge badge--danger">موقوف</span>'}</td>
                  <td>
                    ${
                      u.id === state.user.id
                        ? '<span class="field-hint">حسابك الحالي</span>'
                        : `
                          <div class="actions-row">
                            ${
                              u.role === 'student'
                                ? `<button type="button" class="btn btn--secondary btn--sm" data-reset-dev="${u.id}" title="فك ارتباط الأجهزة المسجلة للطالب">فك ربط الأجهزة</button>`
                                : ''
                            }
                            <button type="button" class="btn ${u.is_active ? 'btn--danger' : 'btn--success'} btn--sm" data-toggle-user="${u.id}" data-next="${u.is_active ? '0' : '1'}">${u.is_active ? 'إيقاف' : 'تفعيل'}</button>
                          </div>
                        `
                    }
                  </td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    panel.querySelectorAll('[data-urole]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        userRoleFilter = btn.dataset.urole;
        await loadAll();
        draw();
      });
    });

    panel.querySelectorAll('[data-reset-dev]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const res = await apiRequest(`/api/admin/users/${btn.dataset.resetDev}/reset-devices`, {
            method: 'POST',
          });
          showToast(res.message, 'success');
          await loadAll();
          draw();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    panel.querySelectorAll('[data-toggle-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest(`/api/admin/users/${btn.dataset.toggleUser}`, {
            method: 'PATCH',
            body: { is_active: btn.dataset.next === '1' },
          });
          showToast('تم تحديث حالة المستخدم', 'success');
          await loadAll();
          draw();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  };

  const renderCoursesPanel = (panel) => {
    const studentList = users.filter((u) => u.role === 'student');
    panel.innerHTML = `
      <div class="card card-pad" style="margin-bottom:20px;">
        <h3 style="font-size:1.05rem;margin-bottom:10px;">تفعيل اشتراك يدوي لطالب (منحة أو دفع مكتبي)</h3>
        <form id="manual-enroll-form" style="display:flex;gap:12px;flex-wrap:wrap;align-items:end;">
          <div class="field" style="flex:1;min-width:220px;">
            <label for="me-student">اختر الطالب</label>
            <select class="select" id="me-student" name="student_id" required>
              ${studentList.map((s) => `<option value="${s.id}">${esc(s.full_name)} (${esc(s.email)})</option>`).join('')}
            </select>
          </div>
          <div class="field" style="flex:1;min-width:220px;">
            <label for="me-course">اختر المقرر</label>
            <select class="select" id="me-course" name="course_id" required>
              ${courses.map((c) => `<option value="${c.id}">${esc(c.title)} (${esc(c.code)})</option>`).join('')}
            </select>
          </div>
          <button type="submit" class="btn btn--primary">تفعيل الاشتراك فوراً</button>
        </form>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>المقرر</th>
              <th>المحاضر</th>
              <th>الفرقة والقسم</th>
              <th>السعر</th>
              <th>الطلاب والإيرادات</th>
              <th>الحالة</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>
            ${courses
              .map(
                (c) => `
                <tr>
                  <td>
                    <strong style="display:block;">${esc(c.title)}</strong>
                    <small class="mono" style="color:var(--ink-muted);">${esc(c.code)}</small>
                  </td>
                  <td>${esc(c.instructor_name)}</td>
                  <td>${esc(c.academic_year)} • ${esc(c.department)}</td>
                  <td class="num"><strong>${formatEGP(c.price_egp)}</strong></td>
                  <td class="num">${c.students_count} طالب • ${formatEGP(c.revenue_egp)}</td>
                  <td>${c.is_published ? '<span class="badge badge--success">منشور</span>' : '<span class="badge badge--neutral">مخفي</span>'}</td>
                  <td>
                    <button type="button" class="btn btn--secondary btn--sm" data-toggle-pub="${c.id}">
                      ${c.is_published ? 'إخفاء' : 'نشر'}
                    </button>
                  </td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    panel.querySelector('#manual-enroll-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try {
        const res = await apiRequest('/api/admin/enrollments', {
          method: 'POST',
          body: { student_id: Number(fd.get('student_id')), course_id: Number(fd.get('course_id')) },
        });
        showToast(res.message, 'success');
        await loadAll();
        draw();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    panel.querySelectorAll('[data-toggle-pub]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const res = await apiRequest(`/api/admin/courses/${btn.dataset.togglePub}/publish`, {
            method: 'PATCH',
          });
          showToast(res.message, 'success');
          await loadAll();
          draw();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  };

  const renderSecurityPanel = (panel) => {
    panel.innerHTML = `
      <div class="kpi-grid num" style="margin-bottom:20px;">
        <div class="kpi-card">
          <div class="kpi-label">الجلسات النشطة الآن</div>
          <div class="kpi-value">${securitySummary.activeSessions || 0}</div>
          <div class="kpi-sub">جلسات JWT موثقة</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">الأجهزة المرتبطة</div>
          <div class="kpi-value">${securitySummary.boundDevices || 0}</div>
          <div class="kpi-sub">الحد الأقصى للطالب: ${esc(settings.max_student_devices || '1')} جهاز</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">محاولات مشاركة مرفوضة</div>
          <div class="kpi-value" style="color:${securitySummary.blockedAttempts ? 'var(--status-danger)' : 'var(--status-success)'};">${securitySummary.blockedAttempts || 0}</div>
          <div class="kpi-sub">تم حظرها تلقائياً</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">محاولات دخول خاطئة</div>
          <div class="kpi-value">${securitySummary.failedLogins || 0}</div>
          <div class="kpi-sub">محمية بـ Rate Limiting</div>
        </div>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>الحدث</th>
              <th>المستخدم</th>
              <th>التفاصيل</th>
              <th>عنوان IP</th>
              <th>التوقيت</th>
            </tr>
          </thead>
          <tbody>
            ${
              !securityLogs.length
                ? `<tr><td colspan="5" style="text-align:center;color:var(--ink-muted);padding:28px;">لا توجد أحداث أمنية مسجلة بعد.</td></tr>`
                : securityLogs
                    .map((log) => {
                      const [label, cls] = SECURITY_EVENT_LABELS[log.event_type] || [
                        log.event_type,
                        'badge--neutral',
                      ];
                      return `
                        <tr>
                          <td><span class="badge ${cls}">${esc(label)}</span></td>
                          <td>
                            ${
                              log.user_name
                                ? `<strong>${esc(log.user_name)}</strong><div class="mono" style="font-size:0.75rem;color:var(--ink-muted);">${esc(log.user_email || '')}</div>`
                                : '<span class="field-hint">زائر / غير مسجل</span>'
                            }
                          </td>
                          <td style="font-size:0.84rem;color:var(--ink-secondary);">${esc(log.details)}</td>
                          <td class="mono" style="font-size:0.78rem;color:var(--ink-muted);">${esc(log.ip_address || '—')}</td>
                          <td style="font-size:0.78rem;color:var(--ink-muted);white-space:nowrap;">${formatDate(log.created_at)}</td>
                        </tr>
                      `;
                    })
                    .join('')
            }
          </tbody>
        </table>
      </div>
    `;
  };

  const renderSettingsPanel = (panel) => {
    panel.innerHTML = `
      <div class="auth-layout">
        <div class="card card-pad">
          <h2 style="font-size:1.2rem;margin-bottom:6px;">إعدادات فودافون كاش وإنستا باي والحماية</h2>
          <p style="font-size:0.86rem;color:var(--ink-secondary);margin-bottom:20px;">
            تُطبّق هذه الإعدادات فوراً على شاشة الدفع ومشغّل المحاضرات وسياسة الأجهزة.
          </p>

          <form id="admin-settings-form" class="form-grid">
            <div class="form-grid form-grid--2">
              <div class="field">
                <label for="s-vf-num">رقم محفظة فودافون كاش</label>
                <input class="input mono" id="s-vf-num" name="vodafone_cash_number" required value="${esc(settings.vodafone_cash_number || '')}" />
              </div>
              <div class="field">
                <label for="s-vf-name">اسم صاحب المحفظة</label>
                <input class="input" id="s-vf-name" name="vodafone_cash_name" value="${esc(settings.vodafone_cash_name || '')}" />
              </div>
            </div>

            <div class="form-grid form-grid--2">
              <div class="field">
                <label for="s-ip-ipa">عنوان إنستا باي (IPA)</label>
                <input class="input mono" id="s-ip-ipa" name="instapay_ipa" required value="${esc(settings.instapay_ipa || '')}" />
              </div>
              <div class="field">
                <label for="s-ip-name">اسم الحساب على إنستا باي</label>
                <input class="input" id="s-ip-name" name="instapay_name" value="${esc(settings.instapay_name || '')}" />
              </div>
            </div>

            <div class="form-grid form-grid--2">
              <div class="field">
                <label for="s-max-dev">الحد الأقصى للأجهزة لكل طالب</label>
                <select class="select" id="s-max-dev" name="max_student_devices">
                  ${[1, 2, 3]
                    .map(
                      (n) =>
                        `<option value="${n}" ${Number(settings.max_student_devices || 1) === n ? 'selected' : ''}>${n === 1 ? 'جهاز واحد فقط (أقصى حماية)' : `${n} أجهزة`}</option>`
                    )
                    .join('')}
                </select>
              </div>
              <div class="field">
                <label for="s-watermark">العلامة المائية المتحركة فوق المحاضرات</label>
                <select class="select" id="s-watermark" name="watermark_enabled">
                  <option value="true" ${settings.watermark_enabled !== 'false' ? 'selected' : ''}>مُفعّلة (اسم ورقم هاتف الطالب)</option>
                  <option value="false" ${settings.watermark_enabled === 'false' ? 'selected' : ''}>معطّلة</option>
                </select>
              </div>
            </div>

            <div class="field">
              <label for="s-wa">رقم واتساب الدعم الفني</label>
              <input class="input mono" id="s-wa" name="support_whatsapp" value="${esc(settings.support_whatsapp || '')}" />
            </div>

            <div class="field">
              <label for="s-ann">شريط الإعلان العلوي للمنصة</label>
              <input class="input" id="s-ann" name="platform_announcement" value="${esc(settings.platform_announcement || '')}" />
            </div>

            <div style="display:flex;justify-content:flex-end;">
              <button type="submit" class="btn btn--primary btn--lg">حفظ إعدادات الدفع والحماية</button>
            </div>
          </form>
        </div>

        <div class="card card-pad">
          <h2 style="font-size:1.2rem;margin-bottom:6px;">تغيير كلمة مرور الأدمن</h2>
          <p style="font-size:0.86rem;color:var(--ink-secondary);margin-bottom:18px;">
            للتشغيل الحقيقي، استبدل كلمة المرور الافتراضية بكلمة مرور قوية من ٨ أحرف على الأقل.
          </p>
          <form id="admin-password-form" class="form-grid">
            <div class="field">
              <label for="ap-cur">كلمة المرور الحالية</label>
              <input class="input" id="ap-cur" name="current_password" type="password" required />
            </div>
            <div class="field">
              <label for="ap-new">كلمة المرور الجديدة</label>
              <input class="input" id="ap-new" name="new_password" type="password" minlength="8" required placeholder="٨ أحرف على الأقل" />
            </div>
            <button type="submit" class="btn btn--primary">تحديث كلمة مرور الأدمن</button>
          </form>
        </div>
      </div>
    `;

    panel.querySelector('#admin-settings-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try {
        const res = await apiRequest('/api/admin/settings', {
          method: 'PUT',
          body: Object.fromEntries(fd.entries()),
        });
        settings = res.settings;
        state.settings = res.settings;
        if (typeof onSettingsChanged === 'function') onSettingsChanged();
        showToast(res.message, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    panel.querySelector('#admin-password-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const fd = new FormData(form);
      try {
        const res = await apiRequest('/api/auth/change-password', {
          method: 'POST',
          body: Object.fromEntries(fd.entries()),
        });
        state.user.using_default_password = false;
        showToast(res.message, 'success');
        form.reset();
        draw();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  };

  const renderNotificationsPanel = (panel) => {
    const c = notifyConfig || {};
    const channelLabel = (ch) =>
      ch === 'telegram'
        ? '<span class="badge badge--emerald">تيليجرام</span>'
        : ch === 'whatsapp'
        ? '<span class="badge badge--success">واتساب</span>'
        : '<span class="badge badge--gold">SMS رسالة نصية</span>';

    panel.innerHTML = `
      <div class="kpi-grid num" style="margin-bottom:22px;">
        <div class="kpi-card">
          <div class="kpi-label">إشعارات تيليجرام الناجحة</div>
          <div class="kpi-value">${notifySummary.telegramSent || 0}</div>
          <div class="kpi-sub">${c.notify_telegram_enabled ? 'القناة مفعّلة' : 'القناة متوقفة'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">إشعارات واتساب الناجحة</div>
          <div class="kpi-value">${notifySummary.whatsappSent || 0}</div>
          <div class="kpi-sub">${c.notify_whatsapp_enabled ? 'القناة مفعّلة' : 'القناة متوقفة'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">الرسائل النصية SMS</div>
          <div class="kpi-value">${notifySummary.smsSent || 0}</div>
          <div class="kpi-sub">${c.notify_sms_enabled ? 'القناة مفعّلة' : 'القناة متوقفة'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">محاولات فاشلة</div>
          <div class="kpi-value" style="color:${notifySummary.failedCount ? 'var(--status-danger)' : 'var(--status-success)'};">${notifySummary.failedCount || 0}</div>
          <div class="kpi-sub">راجع التفاصيل في السجل أدناه</div>
        </div>
      </div>

      <form id="notify-settings-form" class="form-grid" style="margin-bottom:26px;">
        <!-- 1. Telegram -->
        <div class="card card-pad">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
            <div>
              <h3 style="font-size:1.12rem;">١. إشعارات تيليجرام الفورية (Telegram Bot — مجاني)</h3>
              <p class="field-hint">يرسل تنبيهاً فورياً للأدمن عند كل إيصال فودافون كاش أو إنستا باي جديد أو محاولة مشاركة حساب.</p>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-weight:700;cursor:pointer;">
              <input type="checkbox" name="notify_telegram_enabled" ${c.notify_telegram_enabled ? 'checked' : ''} />
              تفعيل تيليجرام
            </label>
          </div>
          <div class="form-grid form-grid--2">
            <div class="field">
              <label for="tg-token">Bot Token (من @BotFather)</label>
              <input class="input mono" id="tg-token" name="telegram_bot_token" type="password" placeholder="${c.has_telegram_token ? `محفوظ (${c.telegram_bot_token_masked}) — اتركه فارغاً للإبقاء عليه` : '123456:ABC-DEF...'}" />
            </div>
            <div class="field">
              <label for="tg-chat">Chat ID أو Group ID</label>
              <input class="input mono" id="tg-chat" name="telegram_chat_id" value="${esc(c.telegram_chat_id || '')}" placeholder="مثال: 987654321 أو -100123456789" />
            </div>
          </div>
          <div style="margin-top:12px;display:flex;justify-content:flex-end;">
            <button type="button" class="btn btn--secondary btn--sm" id="test-telegram-btn">اختبار إرسال تيليجرام الآن</button>
          </div>
        </div>

        <!-- 2. WhatsApp -->
        <div class="card card-pad">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
            <div>
              <h3 style="font-size:1.12rem;">٢. إشعارات واتساب الفورية (WhatsApp API)</h3>
              <p class="field-hint">يرسل رسائل تلقائية للطالب عند استلام الإيصال وعند تفعيل المقرر أو الرفض، وتنبيهات للأدمن.</p>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-weight:700;cursor:pointer;">
              <input type="checkbox" name="notify_whatsapp_enabled" ${c.notify_whatsapp_enabled ? 'checked' : ''} />
              تفعيل واتساب
            </label>
          </div>
          <div class="form-grid form-grid--2">
            <div class="field">
              <label for="wa-prov">مزود خدمة واتساب</label>
              <select class="select" id="wa-prov" name="whatsapp_provider">
                <option value="meta_cloud" ${c.whatsapp_provider !== 'webhook' ? 'selected' : ''}>Meta WhatsApp Cloud API (رسمي)</option>
                <option value="webhook" ${c.whatsapp_provider === 'webhook' ? 'selected' : ''}>بوابة HTTP / Webhook (UltraMsg / Evolution / WaSender)</option>
              </select>
            </div>
            <div class="field">
              <label for="wa-admin">رقم واتساب الأدمن (لتنبيهات الدفع)</label>
              <input class="input mono" id="wa-admin" name="whatsapp_admin_phone" value="${esc(c.whatsapp_admin_phone || '')}" placeholder="010XXXXXXXX" />
            </div>
            <div class="field">
              <label for="wa-pid">Phone Number ID (لـ Meta Cloud)</label>
              <input class="input mono" id="wa-pid" name="whatsapp_phone_number_id" value="${esc(c.whatsapp_phone_number_id || '')}" placeholder="102938475612345" />
            </div>
            <div class="field">
              <label for="wa-url">رابط Webhook API (لبوابات UltraMsg / Evolution)</label>
              <input class="input mono" id="wa-url" name="whatsapp_api_url" value="${esc(c.whatsapp_api_url || '')}" placeholder="https://api.ultramsg.com/instanceXXXX/messages/chat" />
            </div>
          </div>
          <div class="field" style="margin-top:12px;">
            <label for="wa-token">Access Token / API Key</label>
            <input class="input mono" id="wa-token" name="whatsapp_access_token" type="password" placeholder="${c.has_whatsapp_token ? `محفوظ (${c.whatsapp_access_token_masked}) — اتركه فارغاً للإبقاء عليه` : 'EAAG... أو مفتاح البوابة'}" />
          </div>
          <div style="margin-top:12px;display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;">
            <input class="input mono" id="test-wa-phone" style="max-width:210px;padding:6px 10px;" placeholder="رقم الاختبار (010...)" value="${esc(c.whatsapp_admin_phone || '')}" />
            <button type="button" class="btn btn--secondary btn--sm" id="test-whatsapp-btn">اختبار إرسال واتساب</button>
          </div>
        </div>

        <!-- 3. SMS -->
        <div class="card card-pad">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
            <div>
              <h3 style="font-size:1.12rem;">٣. الرسائل النصية القصيرة (SMS)</h3>
              <p class="field-hint">يدعم Twilio العالمي أو أي بوابة رسائل نصية مصرية (SMSMisr / WhySMS / VictoryLink) لإرسال رسائل تفعيل فورية للطلبة.</p>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-weight:700;cursor:pointer;">
              <input type="checkbox" name="notify_sms_enabled" ${c.notify_sms_enabled ? 'checked' : ''} />
              تفعيل رسائل SMS
            </label>
          </div>
          <div class="form-grid form-grid--2">
            <div class="field">
              <label for="sms-prov">مزود خدمة SMS</label>
              <select class="select" id="sms-prov" name="sms_provider">
                <option value="twilio" ${c.sms_provider !== 'custom_http' ? 'selected' : ''}>Twilio SMS REST API</option>
                <option value="custom_http" ${c.sms_provider === 'custom_http' ? 'selected' : ''}>بوابة SMS مصرية (HTTP JSON API)</option>
              </select>
            </div>
            <div class="field">
              <label for="sms-sender">اسم/رقم المرسل (Sender ID / From)</label>
              <input class="input mono" id="sms-sender" name="sms_sender_id" value="${esc(c.sms_sender_id || 'AqlPlatform')}" placeholder="+1234567890 أو AqlPlatform" />
            </div>
            <div class="field">
              <label for="sms-sid">Account SID / Username</label>
              <input class="input mono" id="sms-sid" name="sms_account_sid" value="${esc(c.sms_account_sid || '')}" placeholder="ACxxxxxxxxxxxxxxxxxxxx" />
            </div>
            <div class="field">
              <label for="sms-token">Auth Token / API Key</label>
              <input class="input mono" id="sms-token" name="sms_auth_token" type="password" placeholder="${c.has_sms_token ? `محفوظ (${c.sms_auth_token_masked}) — اتركه فارغاً للإبقاء عليه` : 'مفتاح الـ API'}" />
            </div>
            <div class="field">
              <label for="sms-url">رابط API (للبوابة المصرية المخصصة)</label>
              <input class="input mono" id="sms-url" name="sms_custom_url" value="${esc(c.sms_custom_url || '')}" placeholder="https://smsmisr.com/api/SMS/..." />
            </div>
            <div class="field">
              <label for="sms-admin">رقم SMS للأدمن (اختياري)</label>
              <input class="input mono" id="sms-admin" name="sms_admin_phone" value="${esc(c.sms_admin_phone || '')}" placeholder="010XXXXXXXX" />
            </div>
          </div>
          <div style="margin-top:12px;display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;">
            <input class="input mono" id="test-sms-phone" style="max-width:210px;padding:6px 10px;" placeholder="رقم الاختبار (010...)" value="${esc(c.sms_admin_phone || '')}" />
            <button type="button" class="btn btn--secondary btn--sm" id="test-sms-btn">اختبار إرسال SMS</button>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;">
          <button type="submit" class="btn btn--primary btn--lg">حفظ جميع إعدادات الإشعارات الفورية</button>
        </div>
      </form>

      <div class="section-head" style="margin-bottom:12px;">
        <h3 style="font-size:1.15rem;">سجل تسليم الإشعارات (آخر ٨٠ رسالة)</h3>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>القناة</th>
              <th>المستلم</th>
              <th>الحدث</th>
              <th>محتوى الرسالة</th>
              <th>الحالة واستجابة المزود</th>
              <th>التوقيت</th>
            </tr>
          </thead>
          <tbody>
            ${
              !notifyLogs.length
                ? `<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:28px;">لم يتم إرسال أي إشعارات بعد — فعّل إحدى القنوات أعلاه وجرّب زر الاختبار.</td></tr>`
                : notifyLogs
                    .map(
                      (l) => `
                      <tr>
                        <td>${channelLabel(l.channel)}</td>
                        <td class="mono" style="font-size:0.8rem;">${esc(l.recipient || '—')}</td>
                        <td class="mono" style="font-size:0.78rem;color:var(--ink-secondary);">${esc(l.event_type)}</td>
                        <td style="font-size:0.82rem;max-width:280px;">${esc(l.message)}</td>
                        <td>
                          ${
                            l.status === 'sent'
                              ? '<span class="badge badge--success">تم الإرسال</span>'
                              : '<span class="badge badge--danger">فشل</span>'
                          }
                          <div style="font-size:0.74rem;color:var(--ink-muted);margin-top:3px;max-width:200px;">${esc(l.provider_response)}</div>
                        </td>
                        <td style="font-size:0.78rem;color:var(--ink-muted);white-space:nowrap;">${formatDate(l.created_at)}</td>
                      </tr>
                    `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    `;

    panel.querySelector('#notify-settings-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const fd = new FormData(form);
      const payload = Object.fromEntries(fd.entries());
      payload.notify_telegram_enabled = form.querySelector('[name="notify_telegram_enabled"]').checked;
      payload.notify_whatsapp_enabled = form.querySelector('[name="notify_whatsapp_enabled"]').checked;
      payload.notify_sms_enabled = form.querySelector('[name="notify_sms_enabled"]').checked;

      try {
        const res = await apiRequest('/api/admin/notifications/settings', {
          method: 'PUT',
          body: payload,
        });
        showToast(res.message, 'success');
        await loadAll();
        draw();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    const runTest = async (channel, recipient = '') => {
      try {
        const res = await apiRequest('/api/admin/notifications/test', {
          method: 'POST',
          body: { channel, recipient },
        });
        showToast(res.message, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        await loadAll();
        draw();
      }
    };

    panel.querySelector('#test-telegram-btn')?.addEventListener('click', () => runTest('telegram'));
    panel.querySelector('#test-whatsapp-btn')?.addEventListener('click', () =>
      runTest('whatsapp', panel.querySelector('#test-wa-phone')?.value || '')
    );
    panel.querySelector('#test-sms-btn')?.addEventListener('click', () =>
      runTest('sms', panel.querySelector('#test-sms-phone')?.value || '')
    );
  };

  draw();
}
