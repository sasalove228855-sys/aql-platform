import { apiRequest } from '../api.js';
import { ACADEMIC_YEARS, DEPARTMENTS, state } from '../state.js';
import {
  esc,
  formatEGP,
  formatDate,
  paymentMethodBadge,
  paymentStatusBadge,
  openReceiptLightbox,
  renderLoading,
  showToast,
} from '../ui.js';

export async function renderStudentView(container, onProfileUpdated) {
  if (!state.user) {
    window.location.hash = '#/auth';
    return;
  }

  let activeTab = 'courses';
  let enrolledCourses = [];
  let myPayments = [];

  container.innerHTML = renderLoading('جاري تحميل بوابة الطالب...');

  const loadData = async () => {
    const [cRes, pRes] = await Promise.all([
      apiRequest('/api/courses/student/enrolled'),
      apiRequest('/api/payments/my'),
    ]);
    enrolledCourses = cRes.courses || [];
    myPayments = pRes.payments || [];
    if (pRes.settings) state.settings = pRes.settings;
  };

  try {
    await loadData();
  } catch (err) {
    container.innerHTML = `<div class="container section"><div class="empty-state"><h3>تعذر تحميل البيانات</h3><p>${esc(err.message)}</p></div></div>`;
    return;
  }

  const draw = () => {
    const avgProgress = enrolledCourses.length
      ? Math.round(
          enrolledCourses.reduce((acc, c) => acc + (c.progress_percent || 0), 0) / enrolledCourses.length
        )
      : 0;
    const pendingCount = myPayments.filter((p) => p.status === 'pending').length;
    const totalPaid = myPayments
      .filter((p) => p.status === 'approved')
      .reduce((sum, p) => sum + (p.amount_egp || 0), 0);

    container.innerHTML = `
      <section class="portal-header">
        <div class="container portal-header-inner">
          <div>
            <span class="badge badge--emerald" style="margin-bottom:8px;">بوابة الطالب — كلية الأعمال</span>
            <h1 style="font-size:1.65rem;">أهلاً بك يا ${esc(state.user.full_name)}</h1>
            <p style="color:var(--ink-secondary);font-size:0.92rem;margin-top:4px;">
              ${esc(state.user.academic_year || 'كلية الأعمال')} • ${esc(state.user.department || 'الشعبة العامة')}
            </p>
          </div>
          <a href="#/" class="btn btn--primary">تصفح مقررات جديدة</a>
        </div>
      </section>

      <div class="container">
        <div class="kpi-grid num">
          <div class="kpi-card">
            <div class="kpi-label">مقرراتي المفعّلة</div>
            <div class="kpi-value">${enrolledCourses.length}</div>
            <div class="kpi-sub">متاحة للمذاكرة والاختبارات</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">متوسط الإنجاز الدراسي</div>
            <div class="kpi-value">${avgProgress}%</div>
            <div class="kpi-sub">بناءً على المحاضرات المكتملة</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">طلبات دفع قيد المراجعة</div>
            <div class="kpi-value" style="color:${pendingCount ? 'var(--status-warn)' : 'inherit'};">${pendingCount}</div>
            <div class="kpi-sub">فودافون كاش وإنستا باي</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">إجمالي الاشتراكات المعتمدة</div>
            <div class="kpi-value">${formatEGP(totalPaid)}</div>
            <div class="kpi-sub">جميعها موثقة بالإيصالات</div>
          </div>
        </div>

        <div class="tabs">
          <button type="button" class="tab-btn ${activeTab === 'courses' ? 'is-active' : ''}" data-tab="courses">
            مقرراتي الدراسية <span class="tab-count">${enrolledCourses.length}</span>
          </button>
          <button type="button" class="tab-btn ${activeTab === 'payments' ? 'is-active' : ''}" data-tab="payments">
            سجل مدفوعاتي (فودافون كاش / إنستا باي) <span class="tab-count">${myPayments.length}</span>
          </button>
          <button type="button" class="tab-btn ${activeTab === 'profile' ? 'is-active' : ''}" data-tab="profile">
            بياناتي الأكاديمية
          </button>
        </div>

        <div id="student-tab-panel"></div>
      </div>
    `;

    const panel = container.querySelector('#student-tab-panel');

    if (activeTab === 'courses') {
      if (!enrolledCourses.length) {
        panel.innerHTML = `
          <div class="empty-state">
            <h3>لم تشترك في أي مقرر بعد</h3>
            <p style="margin-bottom:16px;">تصفح مقررات فرقتك الدراسية واشترك بسهولة عبر فودافون كاش أو إنستا باي.</p>
            <a href="#/" class="btn btn--primary">استعراض دليل المقررات</a>
          </div>
        `;
      } else {
        panel.innerHTML = `
          <div class="courses-grid">
            ${enrolledCourses
              .map(
                (c) => `
                <article class="course-card">
                  <a href="#/course/${c.id}" class="course-thumb">
                    <img src="${esc(c.cover_image)}" alt="${esc(c.title)}" />
                    <div class="course-thumb-badges">
                      <span class="course-year-pill">${esc(c.academic_year)}</span>
                      <span class="course-code-pill">${esc(c.code)}</span>
                    </div>
                  </a>
                  <div class="course-body">
                    <span class="course-dept">${esc(c.department)}</span>
                    <h3 class="course-title"><a href="#/course/${c.id}">${esc(c.title)}</a></h3>
                    <div class="course-instructor">المحاضر: ${esc(c.instructor_name)}</div>
                    <div style="margin-top:6px;">
                      <div style="display:flex;justify-content:space-between;font-size:0.8rem;margin-bottom:5px;">
                        <span style="color:var(--ink-secondary);">التقدم: ${c.completed_lessons}/${c.lessons_count} محاضرات</span>
                        <strong class="num">${c.progress_percent}%</strong>
                      </div>
                      <div class="progress-track">
                        <div class="progress-fill" style="width:${c.progress_percent}%;"></div>
                      </div>
                    </div>
                    <div class="course-footer">
                      <span class="field-hint">${c.last_quiz_score ? `آخر اختبار: ${esc(c.last_quiz_score)}` : `${c.quizzes_count} أسئلة تدريبية`}</span>
                      <a href="#/course/${c.id}" class="btn btn--primary btn--sm">متابعة المذاكرة</a>
                    </div>
                  </div>
                </article>
              `
              )
              .join('')}
          </div>
        `;
      }
    } else if (activeTab === 'payments') {
      if (!myPayments.length) {
        panel.innerHTML = `
          <div class="empty-state">
            <h3>لا توجد عمليات دفع مسجلة حتى الآن</h3>
            <p>عند اشتراكك في أي مقرر عبر فودافون كاش أو إنستا باي ستظهر هنا حالة طلبك وإيصالك.</p>
          </div>
        `;
      } else {
        panel.innerHTML = `
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>المقرر</th>
                  <th>وسيلة الدفع</th>
                  <th>المبلغ</th>
                  <th>بيانات التحويل</th>
                  <th>الإيصال</th>
                  <th>الحالة وملاحظة الإدارة</th>
                  <th>التاريخ</th>
                </tr>
              </thead>
              <tbody>
                ${myPayments
                  .map(
                    (p) => `
                    <tr>
                      <td>
                        <strong style="display:block;font-family:var(--font-display);">${esc(p.course_title)}</strong>
                        <small class="mono" style="color:var(--ink-muted);">${esc(p.course_code)}</small>
                      </td>
                      <td>${paymentMethodBadge(p.method)}</td>
                      <td class="num"><strong>${formatEGP(p.amount_egp)}</strong></td>
                      <td>
                        <div class="mono" style="font-size:0.82rem;">من: ${esc(p.sender_account)}</div>
                        <div class="mono" style="font-size:0.8rem;color:var(--ink-muted);">مرجع: ${esc(p.reference_code)}</div>
                      </td>
                      <td>
                        ${
                          p.receipt_url
                            ? `<button type="button" class="receipt-thumb-btn" data-receipt="${esc(p.receipt_url)}" data-title="إيصال ${esc(p.course_title)}">عرض الإيصال</button>`
                            : '—'
                        }
                      </td>
                      <td>
                        <div>${paymentStatusBadge(p.status)}</div>
                        ${
                          p.admin_note
                            ? `<small style="display:block;margin-top:4px;color:var(--ink-secondary);max-width:260px;">${esc(p.admin_note)}</small>`
                            : ''
                        }
                      </td>
                      <td style="font-size:0.82rem;color:var(--ink-muted);white-space:nowrap;">${formatDate(p.created_at)}</td>
                    </tr>
                  `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `;

        panel.querySelectorAll('[data-receipt]').forEach((btn) => {
          btn.addEventListener('click', () =>
            openReceiptLightbox(btn.dataset.receipt, btn.dataset.title)
          );
        });
      }
    } else {
      panel.innerHTML = `
        <div class="auth-layout">
          <div class="card card-pad">
            <h2 style="font-size:1.2rem;margin-bottom:14px;">تحديث بياناتي الأكاديمية</h2>
            <form id="student-profile-form" class="form-grid">
              <div class="field">
                <label for="sp-name">الاسم الكامل</label>
                <input class="input" id="sp-name" name="full_name" required value="${esc(state.user.full_name)}" />
              </div>
              <div class="field">
                <label for="sp-phone">رقم الهاتف</label>
                <input class="input mono" id="sp-phone" name="phone" value="${esc(state.user.phone || '')}" />
              </div>
              <div class="form-grid form-grid--2">
                <div class="field">
                  <label for="sp-year">الفرقة الدراسية</label>
                  <select class="select" id="sp-year" name="academic_year">
                    ${ACADEMIC_YEARS.map(
                      (y) =>
                        `<option value="${esc(y)}" ${state.user.academic_year === y ? 'selected' : ''}>${esc(y)}</option>`
                    ).join('')}
                  </select>
                </div>
                <div class="field">
                  <label for="sp-dept">القسم</label>
                  <select class="select" id="sp-dept" name="department">
                    ${DEPARTMENTS.map(
                      (d) =>
                        `<option value="${esc(d)}" ${state.user.department === d ? 'selected' : ''}>${esc(d)}</option>`
                    ).join('')}
                  </select>
                </div>
              </div>
              <button type="submit" class="btn btn--primary" style="justify-self:start;">حفظ التعديلات</button>
            </form>
          </div>

          <div class="card card-pad">
            <h2 style="font-size:1.2rem;margin-bottom:6px;">تأمين الحساب وكلمة المرور</h2>
            <p style="font-size:0.86rem;color:var(--ink-secondary);margin-bottom:16px;">
              تغيير كلمة المرور ينهي تلقائياً جميع الجلسات الأخرى لحماية حسابك.
            </p>
            <form id="student-password-form" class="form-grid">
              <div class="field">
                <label for="sp-cur-pass">كلمة المرور الحالية</label>
                <input class="input" id="sp-cur-pass" name="current_password" type="password" required />
              </div>
              <div class="field">
                <label for="sp-new-pass">كلمة المرور الجديدة (٨ أحرف على الأقل)</label>
                <input class="input" id="sp-new-pass" name="new_password" type="password" minlength="8" required />
              </div>
              <button type="submit" class="btn btn--secondary" style="justify-self:start;">تحديث كلمة المرور</button>
            </form>

            <div class="security-notice" style="margin-top:20px;">
              <strong style="display:block;margin-bottom:4px;">حماية الجهاز المرتبط:</strong>
              حسابك محمي بسياسة الجهاز المعتمد لمنع مشاركة الحسابات. في حالة تبديل جهازك يرجى التواصل مع إدارة منصة عقل لإعادة ربط الجهاز الجديد.
            </div>
          </div>
        </div>
      `;

      panel.querySelector('#student-profile-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        try {
          const res = await apiRequest('/api/auth/profile', {
            method: 'PATCH',
            body: Object.fromEntries(fd.entries()),
          });
          state.user = res.user;
          if (typeof onProfileUpdated === 'function') onProfileUpdated();
          showToast(res.message, 'success');
          draw();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      panel.querySelector('#student-password-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        try {
          const res = await apiRequest('/api/auth/change-password', {
            method: 'POST',
            body: Object.fromEntries(fd.entries()),
          });
          showToast(res.message, 'success');
          form.reset();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }

    container.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        draw();
      });
    });
  };

  draw();
}
