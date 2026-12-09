import { apiRequest } from '../api.js';
import { ACADEMIC_YEARS, DEPARTMENTS, state } from '../state.js';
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
} from '../ui.js';

export async function renderAdminView(container, onSettingsChanged) {
  if (!state.user || state.user.role !== 'admin') {
    showToast('هذه اللوحة مخصصة لمدير النظام (الأدمن) فقط', 'error');
    window.location.hash = '#/';
    return;
  }

  let activeTab = 'payments'; // 'payments' | 'users' | 'courses' | 'settings'
  let payStatusFilter = 'all';
  let payMethodFilter = 'all';
  let userRoleFilter = 'all';

  let stats = {};
  let settings = {};
  let payments = [];
  let users = [];
  let courses = [];

  container.innerHTML = renderLoading('جاري تحميل لوحة إدارة منصة عقل...');

  const loadAll = async () => {
    const payParams = new URLSearchParams();
    if (payStatusFilter !== 'all') payParams.set('status', payStatusFilter);
    if (payMethodFilter !== 'all') payParams.set('method', payMethodFilter);

    const userParams = new URLSearchParams();
    if (userRoleFilter !== 'all') userParams.set('role', userRoleFilter);

    const [dashRes, payRes, usersRes, coursesRes] = await Promise.all([
      apiRequest('/api/admin/dashboard'),
      apiRequest(`/api/admin/payments?${payParams.toString()}`),
      apiRequest(`/api/admin/users?${userParams.toString()}`),
      apiRequest('/api/admin/courses'),
    ]);

    stats = dashRes.stats || {};
    settings = dashRes.settings || {};
    state.settings = settings;
    payments = payRes.payments || [];
    users = usersRes.users || [];
    courses = coursesRes.courses || [];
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
            <label for="u-pass">كلمة المرور</label>
            <input class="input" id="u-pass" name="password" type="password" minlength="6" required placeholder="٦ أحرف على الأقل" />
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

  const draw = () => {
    container.innerHTML = `
      <section class="portal-header">
        <div class="container portal-header-inner">
          <div>
            <span class="badge badge--gold" style="margin-bottom:8px;">لوحة مدير النظام — أدمن منصة عقل</span>
            <h1 style="font-size:1.65rem;">الإدارة المالية والأكاديمية</h1>
            <p style="color:var(--ink-secondary);font-size:0.92rem;margin-top:4px;">
              اعتماد إيصالات فودافون كاش وإنستا باي، تفعيل اشتراكات الطلاب، وإدارة المحاضرين والمقررات.
            </p>
          </div>
          <div class="actions-row">
            <button type="button" class="btn btn--primary" id="admin-add-user-btn">+ إضافة محاضر / مستخدم</button>
            <a href="#/instructor" class="btn btn--secondary">استوديو المقررات</a>
          </div>
        </div>
      </section>

      <div class="container">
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
            <div class="kpi-label">المجتمع الأكاديمي</div>
            <div class="kpi-value">${(stats.studentsCount || 0) + (stats.instructorsCount || 0)}</div>
            <div class="kpi-sub">${stats.studentsCount || 0} طالب • ${stats.instructorsCount || 0} محاضر</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">المقررات والاشتراكات</div>
            <div class="kpi-value">${stats.enrollmentsCount || 0}</div>
            <div class="kpi-sub">اشتراك فعّال عبر ${stats.coursesCount || 0} مقررات</div>
          </div>
        </div>

        <div class="tabs">
          <button type="button" class="tab-btn ${activeTab === 'payments' ? 'is-active' : ''}" data-atab="payments">
            مدفوعات فودافون كاش وإنستا باي <span class="tab-count">${stats.pendingPayments || 0} معلق</span>
          </button>
          <button type="button" class="tab-btn ${activeTab === 'users' ? 'is-active' : ''}" data-atab="users">
            المستخدمون والصلاحيات <span class="tab-count">${users.length}</span>
          </button>
          <button type="button" class="tab-btn ${activeTab === 'courses' ? 'is-active' : ''}" data-atab="courses">
            المقررات والتفعيل اليدوي <span class="tab-count">${courses.length}</span>
          </button>
          <button type="button" class="tab-btn ${activeTab === 'settings' ? 'is-active' : ''}" data-atab="settings">
            إعدادات فودافون كاش وإنستا باي
          </button>
        </div>

        <div id="admin-tab-panel"></div>
      </div>
    `;

    container.querySelector('#admin-add-user-btn')?.addEventListener('click', openCreateUserModal);
    container.querySelectorAll('[data-atab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.atab;
        draw();
      });
    });

    const panel = container.querySelector('#admin-tab-panel');
    if (activeTab === 'payments') renderPaymentsPanel(panel);
    else if (activeTab === 'users') renderUsersPanel(panel);
    else if (activeTab === 'courses') renderCoursesPanel(panel);
    else renderSettingsPanel(panel);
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
              <th>المقرر والمبلغ</th>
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
                          <strong style="display:block;font-size:0.88rem;">${esc(p.course_title)}</strong>
                          <span class="num" style="color:var(--brand-emerald);font-weight:700;">${formatEGP(p.amount_egp)}</span>
                        </td>
                        <td>${paymentMethodBadge(p.method)}</td>
                        <td>
                          <div class="mono" style="font-size:0.82rem;">${esc(p.sender_account)}</div>
                          <div class="mono" style="font-size:0.78rem;color:var(--ink-muted);">Ref: ${esc(p.reference_code)}</div>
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
                          ${
                            p.status === 'pending'
                              ? `
                                <div class="actions-row">
                                  <button type="button" class="btn btn--success btn--sm" data-approve-pay="${p.id}">قبول وتفعيل</button>
                                  <button type="button" class="btn btn--danger btn--sm" data-reject-pay="${p.id}">رفض</button>
                                </div>
                              `
                              : `<small style="color:var(--ink-secondary);display:block;max-width:200px;">${esc(p.admin_note || 'تمت المراجعة')}</small>`
                          }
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
              <th>النشاط</th>
              <th>الحالة</th>
              <th>إجراء</th>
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
                  <td class="num" style="font-size:0.84rem;color:var(--ink-secondary);">
                    ${u.role === 'instructor' ? `${u.courses_count} مقررات` : u.role === 'student' ? `${u.enrollments_count} اشتراكات` : 'إدارة كاملة'}
                  </td>
                  <td>${u.is_active ? '<span class="badge badge--success">نشط</span>' : '<span class="badge badge--danger">موقوف</span>'}</td>
                  <td>
                    ${
                      u.id === state.user.id
                        ? '<span class="field-hint">حسابك الحالي</span>'
                        : `<button type="button" class="btn ${u.is_active ? 'btn--danger' : 'btn--success'} btn--sm" data-toggle-user="${u.id}" data-next="${u.is_active ? '0' : '1'}">${u.is_active ? 'إيقاف الحساب' : 'إعادة التفعيل'}</button>`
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

  const renderSettingsPanel = (panel) => {
    panel.innerHTML = `
      <div class="card card-pad" style="max-width:740px;">
        <h2 style="font-size:1.2rem;margin-bottom:6px;">إعدادات استلام المدفوعات (فودافون كاش وإنستا باي)</h2>
        <p style="font-size:0.88rem;color:var(--ink-secondary);margin-bottom:20px;">
          تظهر هذه البيانات مباشرة لجميع الطلاب في نافذة الدفع عند الاشتراك في أي مقرر.
        </p>

        <form id="admin-settings-form" class="form-grid">
          <div class="form-grid form-grid--2">
            <div class="field">
              <label for="s-vf-num">رقم محفظة فودافون كاش</label>
              <input class="input mono" id="s-vf-num" name="vodafone_cash_number" required value="${esc(settings.vodafone_cash_number || '')}" />
            </div>
            <div class="field">
              <label for="s-vf-name">اسم صاحب محفظة فودافون كاش</label>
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

          <div class="field">
            <label for="s-wa">رقم واتساب الدعم الفني</label>
            <input class="input mono" id="s-wa" name="support_whatsapp" value="${esc(settings.support_whatsapp || '')}" />
          </div>

          <div class="field">
            <label for="s-ann">شريط الإعلان العلوي للمنصة</label>
            <input class="input" id="s-ann" name="platform_announcement" value="${esc(settings.platform_announcement || '')}" />
          </div>

          <div style="display:flex;justify-content:flex-end;">
            <button type="submit" class="btn btn--primary btn--lg">حفظ إعدادات الدفع</button>
          </div>
        </form>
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
  };

  draw();
}
