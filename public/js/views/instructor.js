import { apiRequest } from '../api.js';
import { ACADEMIC_YEARS, DEPARTMENTS, SEMESTERS, COVER_OPTIONS, state } from '../state.js';
import { esc, formatEGP, formatDate, openModal, renderLoading, showToast } from '../ui.js';

export async function renderInstructorView(container) {
  if (!state.user || !['instructor', 'admin'].includes(state.user.role)) {
    showToast('هذه اللوحة مخصصة للمحاضرين وإدارة المنصة فقط', 'error');
    window.location.hash = '#/';
    return;
  }

  let stats = { coursesCount: 0, totalStudents: 0, totalRevenue: 0, totalLessons: 0 };
  let courses = [];
  let managingCourseId = null;
  let managedData = null;
  let manageTab = 'lessons'; // 'lessons' | 'quizzes' | 'students'

  const loadDashboard = async () => {
    const res = await apiRequest('/api/instructor/dashboard');
    stats = res.stats;
    courses = res.courses || [];
  };

  const loadManagedCourse = async (courseId) => {
    managingCourseId = courseId;
    managedData = await apiRequest(`/api/instructor/courses/${courseId}/manage`);
  };

  container.innerHTML = renderLoading('جاري تحميل لوحة المحاضر...');
  try {
    await loadDashboard();
  } catch (err) {
    container.innerHTML = `<div class="container section"><div class="empty-state"><h3>تعذر تحميل لوحة المحاضر</h3><p>${esc(err.message)}</p></div></div>`;
    return;
  }

  const openCourseModal = (existing = null) => {
    const isEdit = Boolean(existing);
    openModal({
      title: isEdit ? `تعديل المقرر — ${existing.title}` : 'إنشاء مقرر دراسي جديد',
      large: true,
      contentHtml: `
        <form id="course-crud-form" class="form-grid">
          <div class="form-grid form-grid--2">
            <div class="field">
              <label for="c-title">عنوان المقرر</label>
              <input class="input" id="c-title" name="title" required value="${esc(existing?.title || '')}" placeholder="مثال: محاسبة التكاليف (١)" />
            </div>
            <div class="field">
              <label for="c-code">كود المادة</label>
              <input class="input mono" id="c-code" name="code" required value="${esc(existing?.code || '')}" placeholder="ACC-202" />
            </div>
          </div>

          <div class="form-grid form-grid--2">
            <div class="field">
              <label for="c-year">الفرقة الدراسية</label>
              <select class="select" id="c-year" name="academic_year">
                ${ACADEMIC_YEARS.map(
                  (y) =>
                    `<option value="${esc(y)}" ${existing?.academic_year === y ? 'selected' : ''}>${esc(y)}</option>`
                ).join('')}
              </select>
            </div>
            <div class="field">
              <label for="c-dept">القسم</label>
              <select class="select" id="c-dept" name="department">
                ${DEPARTMENTS.map(
                  (d) =>
                    `<option value="${esc(d)}" ${existing?.department === d ? 'selected' : ''}>${esc(d)}</option>`
                ).join('')}
              </select>
            </div>
          </div>

          <div class="form-grid form-grid--2">
            <div class="field">
              <label for="c-sem">الفصل الدراسي</label>
              <select class="select" id="c-sem" name="semester">
                ${SEMESTERS.map(
                  (s) =>
                    `<option value="${esc(s)}" ${existing?.semester === s ? 'selected' : ''}>${esc(s)}</option>`
                ).join('')}
              </select>
            </div>
            <div class="field">
              <label for="c-price">سعر الاشتراك (جنيه مصري)</label>
              <input class="input num" id="c-price" name="price_egp" type="number" min="0" required value="${esc(existing?.price_egp ?? 200)}" />
            </div>
          </div>

          <div class="field">
            <label for="c-cover">صورة غلاف المقرر</label>
            <select class="select" id="c-cover" name="cover_image">
              ${COVER_OPTIONS.map(
                (opt) =>
                  `<option value="${esc(opt.value)}" ${existing?.cover_image === opt.value ? 'selected' : ''}>${esc(opt.label)}</option>`
              ).join('')}
            </select>
          </div>

          <div class="field">
            <label for="c-desc">وصف المقرر وأهدافه التعليمية</label>
            <textarea class="textarea" id="c-desc" name="description" required placeholder="اكتب وصفاً واضحاً لمحتوى المنهج وما سيتقنه الطالب...">${esc(existing?.description || '')}</textarea>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="btn btn--secondary" id="c-cancel">إلغاء</button>
            <button type="submit" class="btn btn--primary">${isEdit ? 'حفظ التعديلات' : 'نشر المقرر'}</button>
          </div>
        </form>
      `,
      onMount(body, close) {
        body.querySelector('#c-cancel')?.addEventListener('click', close);
        body.querySelector('#course-crud-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const payload = Object.fromEntries(fd.entries());
          payload.price_egp = Number(payload.price_egp);
          try {
            if (isEdit) {
              await apiRequest(`/api/instructor/courses/${existing.id}`, {
                method: 'PUT',
                body: payload,
              });
              showToast('تم تحديث بيانات المقرر', 'success');
            } else {
              await apiRequest('/api/instructor/courses', {
                method: 'POST',
                body: payload,
              });
              showToast('تم إنشاء المقرر بنجاح', 'success');
            }
            close();
            await loadDashboard();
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
            <span class="badge badge--emerald" style="margin-bottom:8px;">بوابة المحاضر الأكاديمي</span>
            <h1 style="font-size:1.65rem;">أهلاً بك، ${esc(state.user.full_name)}</h1>
            <p style="color:var(--ink-secondary);font-size:0.92rem;margin-top:4px;">
              أدِر مقرراتك، أضف المحاضرات والاختبارات، وتابع تقدم طلبة كلية الأعمال المسجلين معك.
            </p>
          </div>
          <div class="actions-row">
            <button type="button" class="btn btn--primary" id="new-course-btn">+ إضافة مقرر جديد</button>
            <a href="#/account" class="btn btn--secondary">تغيير كلمة المرور</a>
          </div>
        </div>
      </section>

      <div class="container">
        <div class="kpi-grid num">
          <div class="kpi-card">
            <div class="kpi-label">إجمالي مقرراتي</div>
            <div class="kpi-value">${stats.coursesCount}</div>
            <div class="kpi-sub">مقررات كلية الأعمال</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">الطلاب المسجلون</div>
            <div class="kpi-value">${stats.totalStudents}</div>
            <div class="kpi-sub">اشتراكات فعّالة</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">إجمالي المحاضرات</div>
            <div class="kpi-value">${stats.totalLessons}</div>
            <div class="kpi-sub">شروحات وملخصات مرفوعة</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">إيرادات الاشتراكات المعتمدة</div>
            <div class="kpi-value" style="color:var(--brand-emerald);">${formatEGP(stats.totalRevenue)}</div>
            <div class="kpi-sub">عبر فودافون كاش وإنستا باي</div>
          </div>
        </div>

        ${managingCourseId && managedData ? renderManageSection() : renderCoursesTable()}
      </div>
    `;

    container.querySelector('#new-course-btn')?.addEventListener('click', () => openCourseModal(null));

    if (!managingCourseId) {
      container.querySelectorAll('[data-manage]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await loadManagedCourse(Number(btn.dataset.manage));
            manageTab = 'lessons';
            draw();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });

      container.querySelectorAll('[data-edit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const target = courses.find((c) => c.id === Number(btn.dataset.edit));
          if (target) openCourseModal(target);
        });
      });

      container.querySelectorAll('[data-delete]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = Number(btn.dataset.delete);
          if (!confirm('هل أنت متأكد من حذف هذا المقرر وجميع محاضراته؟')) return;
          try {
            await apiRequest(`/api/instructor/courses/${id}`, { method: 'DELETE' });
            showToast('تم حذف المقرر بنجاح', 'success');
            await loadDashboard();
            draw();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } else {
      bindManageEvents();
    }
  };

  const renderCoursesTable = () => {
    if (!courses.length) {
      return `
        <div class="empty-state">
          <h3>لم تقم بإضافة أي مقرر بعد</h3>
          <p>ابدأ بإضافة أول مقرر دراسي لطلبة كلية الأعمال.</p>
        </div>
      `;
    }

    return `
      <div class="section-head" style="margin-bottom:14px;">
        <h2 style="font-size:1.25rem;">مقرراتي الدراسية</h2>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>المقرر</th>
              <th>الفرقة والقسم</th>
              <th>السعر</th>
              <th>المحاضرات / الأسئلة</th>
              <th>الطلاب والإيرادات</th>
              <th>الحالة</th>
              <th>الإجراءات</th>
            </tr>
          </thead>
          <tbody>
            ${courses
              .map(
                (c) => `
                <tr>
                  <td>
                    <strong style="display:block;font-family:var(--font-display);">${esc(c.title)}</strong>
                    <small class="mono" style="color:var(--ink-muted);">${esc(c.code)}</small>
                  </td>
                  <td>
                    <div>${esc(c.academic_year)}</div>
                    <small style="color:var(--ink-muted);">${esc(c.department)}</small>
                  </td>
                  <td class="num"><strong>${formatEGP(c.price_egp)}</strong></td>
                  <td class="num">${c.lessons_count} محاضرات • ${c.quizzes_count} أسئلة</td>
                  <td class="num">
                    <div><strong>${c.students_count}</strong> طالب</div>
                    <small style="color:var(--brand-emerald);">${formatEGP(c.revenue_egp)}</small>
                  </td>
                  <td>${c.is_published ? '<span class="badge badge--success">منشور</span>' : '<span class="badge badge--neutral">مخفي</span>'}</td>
                  <td>
                    <div class="actions-row">
                      <button type="button" class="btn btn--primary btn--sm" data-manage="${c.id}">إدارة المحتوى</button>
                      <button type="button" class="btn btn--secondary btn--sm" data-edit="${c.id}">تعديل</button>
                      <button type="button" class="btn btn--danger btn--sm" data-delete="${c.id}">حذف</button>
                    </div>
                  </td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  };

  const renderManageSection = () => {
    const { course, lessons, quizzes, students } = managedData;
    return `
      <div class="card card-pad" style="margin-bottom:20px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
          <div>
            <button type="button" class="btn btn--ghost btn--sm" id="back-to-courses-btn" style="margin-bottom:6px;">← العودة لقائمة مقرراتي</button>
            <h2 style="font-size:1.35rem;">إدارة مقرر: ${esc(course.title)} <span class="badge badge--neutral mono">${esc(course.code)}</span></h2>
          </div>
          <a href="#/course/${course.id}" class="btn btn--secondary btn--sm">معاينة صفحة المقرر كطالب</a>
        </div>
      </div>

      <div class="tabs">
        <button type="button" class="tab-btn ${manageTab === 'lessons' ? 'is-active' : ''}" data-mtab="lessons">
          المحاضرات والملخصات <span class="tab-count">${lessons.length}</span>
        </button>
        <button type="button" class="tab-btn ${manageTab === 'quizzes' ? 'is-active' : ''}" data-mtab="quizzes">
          بنك الأسئلة <span class="tab-count">${quizzes.length}</span>
        </button>
        <button type="button" class="tab-btn ${manageTab === 'students' ? 'is-active' : ''}" data-mtab="students">
          الطلاب المسجلون <span class="tab-count">${students.length}</span>
        </button>
      </div>

      ${
        manageTab === 'lessons'
          ? `
            <div class="auth-layout">
              <div class="card card-pad">
                <h3 style="font-size:1.08rem;margin-bottom:14px;">المحاضرات الحالية (${lessons.length})</h3>
                ${
                  !lessons.length
                    ? '<p class="field-hint">لم تُضف محاضرات بعد.</p>'
                    : `<div class="lesson-list">
                        ${lessons
                          .map(
                            (l) => `
                            <div class="lesson-item" style="cursor:default;">
                              <div>
                                <strong style="display:block;font-size:0.9rem;">${l.order_index}. ${esc(l.title)}</strong>
                                <small style="color:var(--ink-muted);">${l.duration_minutes} دقيقة ${l.is_free_preview ? '• معاينة مجانية' : ''}</small>
                              </div>
                              <button type="button" class="btn btn--danger btn--sm" data-del-lesson="${l.id}">حذف</button>
                            </div>
                          `
                          )
                          .join('')}
                      </div>`
                }
              </div>

              <div class="card card-pad">
                <h3 style="font-size:1.08rem;margin-bottom:14px;">إضافة محاضرة جديدة</h3>
                <form id="add-lesson-form" class="form-grid">
                  <div class="field">
                    <label for="l-title">عنوان المحاضرة</label>
                    <input class="input" id="l-title" name="title" required placeholder="مثال: التسويات الجردية للإيرادات والمصروفات" />
                  </div>
                  <div class="form-grid form-grid--2">
                    <div class="field">
                      <label for="l-dur">المدة (دقيقة)</label>
                      <input class="input num" id="l-dur" name="duration_minutes" type="number" min="5" value="45" />
                    </div>
                    <div class="field">
                      <label for="l-attach">اسم الملخص المرفق</label>
                      <input class="input" id="l-attach" name="attachment_label" placeholder="ملخص المحاضرة (PDF)" />
                    </div>
                  </div>
                  <div class="field">
                    <label for="l-video">رابط الفيديو المحمي (Bunny Stream / Vimeo / YouTube / MP4)</label>
                    <input class="input mono" id="l-video" name="video_url" placeholder="https://iframe.mediadelivery.net/embed/... أو vimeo.com/... أو youtu.be/..." />
                  </div>
                  <div class="field">
                    <label for="l-summary">ملخص ونقاط المحاضرة</label>
                    <textarea class="textarea" id="l-summary" name="summary" required placeholder="اكتب أهم المفاهيم والقوانين التي تتناولها المحاضرة..."></textarea>
                  </div>
                  <label style="display:flex;align-items:center;gap:8px;font-size:0.88rem;cursor:pointer;">
                    <input type="checkbox" name="is_free_preview" />
                    إتاحة هذه المحاضرة كمعاينة مجانية للزوار
                  </label>
                  <button type="submit" class="btn btn--primary">إضافة المحاضرة للمقرر</button>
                </form>
              </div>
            </div>
          `
          : manageTab === 'quizzes'
          ? `
            <div class="auth-layout">
              <div class="card card-pad">
                <h3 style="font-size:1.08rem;margin-bottom:14px;">أسئلة الاختبار (${quizzes.length})</h3>
                ${
                  !quizzes.length
                    ? '<p class="field-hint">لا توجد أسئلة مضافة لهذا المقرر بعد.</p>'
                    : quizzes
                        .map(
                          (q, i) => `
                          <div style="padding:14px;border:1px solid var(--border-subtle);border-radius:10px;margin-bottom:10px;">
                            <div style="display:flex;justify-content:space-between;gap:10px;align-items:start;">
                              <strong style="font-size:0.92rem;">س${i + 1}: ${esc(q.question)}</strong>
                              <button type="button" class="btn btn--danger btn--sm" data-del-quiz="${q.id}">حذف</button>
                            </div>
                            <small style="display:block;margin-top:6px;color:var(--brand-emerald);">الإجابة الصحيحة: ${esc(q['option_' + q.correct_option])}</small>
                          </div>
                        `
                        )
                        .join('')
                }
              </div>

              <div class="card card-pad">
                <h3 style="font-size:1.08rem;margin-bottom:14px;">إضافة سؤال اختيار من متعدد</h3>
                <form id="add-quiz-form" class="form-grid">
                  <div class="field">
                    <label for="q-text">نص السؤال</label>
                    <textarea class="textarea" id="q-text" name="question" required style="min-height:70px;"></textarea>
                  </div>
                  <div class="form-grid form-grid--2">
                    <div class="field"><label>الاختيار (أ)</label><input class="input" name="option_a" required /></div>
                    <div class="field"><label>الاختيار (ب)</label><input class="input" name="option_b" required /></div>
                    <div class="field"><label>الاختيار (ج)</label><input class="input" name="option_c" required /></div>
                    <div class="field"><label>الاختيار (د)</label><input class="input" name="option_d" required /></div>
                  </div>
                  <div class="field">
                    <label for="q-correct">الإجابة الصحيحة</label>
                    <select class="select" id="q-correct" name="correct_option">
                      <option value="a">الاختيار (أ)</option>
                      <option value="b">الاختيار (ب)</option>
                      <option value="c">الاختيار (ج)</option>
                      <option value="d">الاختيار (د)</option>
                    </select>
                  </div>
                  <div class="field">
                    <label for="q-exp">تفسير الإجابة (يظهر للطالب بعد التصحيح)</label>
                    <input class="input" id="q-exp" name="explanation" placeholder="شرح موجز للقاعدة أو المعادلة" />
                  </div>
                  <button type="submit" class="btn btn--primary">حفظ السؤال</button>
                </form>
              </div>
            </div>
          `
          : `
            <div class="table-wrap">
              <table class="table">
                <thead>
                  <tr>
                    <th>اسم الطالب</th>
                    <th>الفرقة والقسم</th>
                    <th>الهاتف والبريد</th>
                    <th>تاريخ الاشتراك</th>
                    <th>نسبة الإنجاز</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    !students.length
                      ? `<tr><td colspan="5" style="text-align:center;color:var(--ink-muted);padding:28px;">لا يوجد طلاب مسجلون في هذا المقرر بعد.</td></tr>`
                      : students
                          .map(
                            (s) => `
                            <tr>
                              <td><strong>${esc(s.full_name)}</strong></td>
                              <td>${esc(s.academic_year)} • ${esc(s.department)}</td>
                              <td class="mono" style="font-size:0.82rem;">${esc(s.phone)}<br/>${esc(s.email)}</td>
                              <td style="font-size:0.84rem;color:var(--ink-muted);">${formatDate(s.enrolled_at)}</td>
                              <td class="num"><strong>${s.progress_percent}%</strong> (${s.completed_lessons}/${lessons.length})</td>
                            </tr>
                          `
                          )
                          .join('')
                  }
                </tbody>
              </table>
            </div>
          `
      }
    `;
  };

  const bindManageEvents = () => {
    container.querySelector('#back-to-courses-btn')?.addEventListener('click', async () => {
      managingCourseId = null;
      managedData = null;
      await loadDashboard();
      draw();
    });

    container.querySelectorAll('[data-mtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        manageTab = btn.dataset.mtab;
        draw();
      });
    });

    container.querySelector('#add-lesson-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const payload = Object.fromEntries(fd.entries());
      payload.is_free_preview = fd.get('is_free_preview') === 'on';
      payload.duration_minutes = Number(payload.duration_minutes) || 40;
      try {
        await apiRequest(`/api/instructor/courses/${managingCourseId}/lessons`, {
          method: 'POST',
          body: payload,
        });
        showToast('تمت إضافة المحاضرة بنجاح', 'success');
        await loadManagedCourse(managingCourseId);
        await loadDashboard();
        draw();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-del-lesson]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest(`/api/instructor/lessons/${btn.dataset.delLesson}`, { method: 'DELETE' });
          showToast('تم حذف المحاضرة', 'success');
          await loadManagedCourse(managingCourseId);
          await loadDashboard();
          draw();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelector('#add-quiz-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try {
        await apiRequest(`/api/instructor/courses/${managingCourseId}/quizzes`, {
          method: 'POST',
          body: Object.fromEntries(fd.entries()),
        });
        showToast('تمت إضافة السؤال للاختبار', 'success');
        await loadManagedCourse(managingCourseId);
        draw();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-del-quiz]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest(`/api/instructor/quizzes/${btn.dataset.delQuiz}`, { method: 'DELETE' });
          showToast('تم حذف السؤال', 'success');
          await loadManagedCourse(managingCourseId);
          draw();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  };

  draw();
}
