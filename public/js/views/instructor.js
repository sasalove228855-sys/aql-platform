import { apiRequest, uploadFileWithProgress } from '../api.js?v=3';
import { ACADEMIC_YEARS, DEPARTMENTS, SEMESTERS, COVER_OPTIONS, state } from '../state.js?v=3';
import { esc, formatEGP, formatDate, openModal, renderLoading, showToast } from '../ui.js?v=3';

function resolveInstructorMedia(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return { type: 'none', src: '' };
  if (url.startsWith('/uploads/videos/') || /\.(mp4|webm|ogg)(\?.*)?$/i.test(url)) {
    return { type: 'video', src: url };
  }
  const bunnyMatch = url.match(
    /(?:iframe\.mediadelivery\.net|video\.bunnycdn\.com)\/(?:play|embed)\/([^/?#]+)\/([^/?#]+)/i
  );
  if (bunnyMatch) {
    return {
      type: 'iframe',
      src: `https://iframe.mediadelivery.net/embed/${bunnyMatch[1]}/${bunnyMatch[2]}?autoplay=false&preload=true&responsive=true`,
    };
  }
  const vimeoPlayer = url.match(/player\.vimeo\.com\/video\/(\d+)(?:\?([^#]+))?/i);
  if (vimeoPlayer) {
    const qs = vimeoPlayer[2]
      ? `${vimeoPlayer[2]}&dnt=1&title=0&byline=0&portrait=0`
      : 'dnt=1&title=0&byline=0&portrait=0';
    return { type: 'iframe', src: `https://player.vimeo.com/video/${vimeoPlayer[1]}?${qs}` };
  }
  const vimeoStd = url.match(/vimeo\.com\/(?:manage\/videos\/)?(\d+)(?:\/([a-zA-Z0-9]+))?/i);
  if (vimeoStd) {
    const hashParam = vimeoStd[2] ? `h=${vimeoStd[2]}&` : '';
    return {
      type: 'iframe',
      src: `https://player.vimeo.com/video/${vimeoStd[1]}?${hashParam}dnt=1&title=0&byline=0&portrait=0`,
    };
  }
  const ytMatch = url.match(
    /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i
  );
  if (ytMatch) {
    return {
      type: 'iframe',
      src: `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?rel=0&modestbranding=1`,
    };
  }
  if (url.includes('cloudflarestream.com')) {
    return { type: 'iframe', src: url };
  }
  return { type: 'none', src: '' };
}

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
                          .map((l) => {
                            const vUrl = String(l.video_url || '').trim();
                            const isUploadedMp4 = vUrl.startsWith('/uploads/videos/');
                            const hasPdf =
                              l.attachment_url &&
                              (l.attachment_url.startsWith('/uploads/pdfs/') ||
                                /\.pdf(\?.*)?$/i.test(l.attachment_url) ||
                                /^https?:\/\//i.test(l.attachment_url));
                            return `
                              <div class="lesson-item" style="cursor:default;align-items:center;">
                                <div>
                                  <strong style="display:block;font-size:0.9rem;">${l.order_index}. ${esc(l.title)}</strong>
                                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:4px;">
                                    <small style="color:var(--ink-muted);">${l.duration_minutes} دقيقة</small>
                                    ${l.is_free_preview ? '<span class="badge badge--gold">معاينة مجانية</span>' : ''}
                                    ${
                                      isUploadedMp4
                                        ? '<span class="badge badge--emerald">🎬 فيديو MP4</span>'
                                        : vUrl
                                        ? '<span class="badge badge--neutral">▶ فيديو خارجي</span>'
                                        : ''
                                    }
                                    ${hasPdf ? '<span class="badge badge--success">📄 PDF</span>' : ''}
                                  </div>
                                </div>
                                <div class="actions-row" style="flex-wrap:wrap;">
                                  <button type="button" class="btn btn--primary btn--sm" data-preview-lesson="${l.id}">معاينة / تشغيل</button>
                                  <button type="button" class="btn btn--secondary btn--sm" data-edit-lesson="${l.id}">تعديل</button>
                                  <button type="button" class="btn btn--danger btn--sm" data-del-lesson="${l.id}">حذف</button>
                                </div>
                              </div>
                            `;
                          })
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

                  <div class="field">
                    <label for="l-dur">مدة المحاضرة (دقيقة)</label>
                    <input class="input num" id="l-dur" name="duration_minutes" type="number" min="5" value="45" />
                  </div>

                  <!-- Direct MP4/WebM Video Upload + External URL -->
                  <div class="field">
                    <label>فيديو المحاضرة (رفع مباشر من الجهاز أو رابط خارجي)</label>
                    <div class="upload-box">
                      <div class="upload-box-row">
                        <div>
                          <strong style="display:block;font-size:0.86rem;">رفع ملف فيديو MP4 / WebM مباشر (حتى 500MB)</strong>
                          <span class="field-hint" id="vid-upload-status">يدعم البث المتدرج (HTTP Range Streaming) والتقديم والتأخير بسلاسة</span>
                        </div>
                        <label class="btn btn--secondary btn--sm" style="cursor:pointer;">
                          اختيار فيديو
                          <input type="file" id="l-video-file" accept="video/mp4,video/webm,video/ogg,.mp4,.webm,.ogg" hidden />
                        </label>
                      </div>
                      <div class="upload-progress-wrap" id="vid-upload-progress-wrap" hidden>
                        <div class="upload-progress-meta">
                          <span id="vid-upload-label">جاري رفع الفيديو...</span>
                          <span class="num" id="vid-upload-pct">0%</span>
                        </div>
                        <div class="progress-track">
                          <div class="progress-fill" id="vid-upload-bar" style="width:0%;"></div>
                        </div>
                      </div>
                    </div>
                    <input class="input mono" id="l-video" name="video_url" style="margin-top:6px;" placeholder="أو الصق رابط خارجي: Bunny Stream / Vimeo / YouTube / MP4" />
                  </div>

                  <!-- Direct PDF Upload + Label -->
                  <div class="field">
                    <label>ملزمة / ملخص المحاضرة (PDF)</label>
                    <div class="upload-box">
                      <div class="upload-box-row">
                        <div>
                          <strong style="display:block;font-size:0.86rem;">رفع ملف PDF مباشر من الجهاز (حتى 50MB)</strong>
                          <span class="field-hint" id="pdf-upload-status">سيتم حفظ رابط الملزمة تلقائياً ليظهر زر الفتح والتحميل للطالب</span>
                        </div>
                        <label class="btn btn--secondary btn--sm" style="cursor:pointer;">
                          اختيار ملف PDF
                          <input type="file" id="l-pdf-file" accept="application/pdf,.pdf" hidden />
                        </label>
                      </div>
                      <div class="upload-progress-wrap" id="pdf-upload-progress-wrap" hidden>
                        <div class="upload-progress-meta">
                          <span id="pdf-upload-label">جاري رفع الملزمة...</span>
                          <span class="num" id="pdf-upload-pct">0%</span>
                        </div>
                        <div class="progress-track">
                          <div class="progress-fill" id="pdf-upload-bar" style="width:0%;"></div>
                        </div>
                      </div>
                    </div>
                    <input type="hidden" id="l-attach-url" name="attachment_url" value="" />
                    <input class="input" id="l-attach" name="attachment_label" style="margin-top:6px;" placeholder="اسم الملزمة الظاهر للطالب (مثال: ملزمة المحاضرة الأولى PDF)" />
                  </div>

                  <div class="field">
                    <label for="l-summary">ملخص ونقاط المحاضرة</label>
                    <textarea class="textarea" id="l-summary" name="summary" required placeholder="اكتب أهم المفاهيم والقوانين التي تتناولها المحاضرة..."></textarea>
                  </div>

                  <label style="display:flex;align-items:center;gap:8px;font-size:0.88rem;cursor:pointer;">
                    <input type="checkbox" name="is_free_preview" />
                    إتاحة هذه المحاضرة كمعاينة مجانية للزوار
                  </label>
                  <button type="submit" class="btn btn--primary" id="add-lesson-submit-btn">إضافة المحاضرة للمقرر</button>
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

    let activeUploads = 0;
    const syncSubmitBtn = () => {
      const btn = container.querySelector('#add-lesson-submit-btn');
      if (!btn) return;
      btn.disabled = activeUploads > 0;
      btn.textContent = activeUploads > 0 ? 'جاري رفع الملفات...' : 'إضافة المحاضرة للمقرر';
    };

    container.querySelector('#l-video-file')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 500 * 1024 * 1024) {
        showToast('حجم الفيديو يجب ألا يتجاوز 500 ميجابايت', 'error');
        return;
      }

      const wrap = container.querySelector('#vid-upload-progress-wrap');
      const bar = container.querySelector('#vid-upload-bar');
      const pctEl = container.querySelector('#vid-upload-pct');
      const lblEl = container.querySelector('#vid-upload-label');
      const statusEl = container.querySelector('#vid-upload-status');
      const urlInput = container.querySelector('#l-video');

      wrap.hidden = false;
      bar.style.width = '0%';
      pctEl.textContent = '0%';
      lblEl.textContent = `جاري رفع: ${file.name}`;
      activeUploads += 1;
      syncSubmitBtn();

      try {
        const res = await uploadFileWithProgress(
          '/api/instructor/upload/video',
          file,
          'video',
          (pct) => {
            bar.style.width = `${pct}%`;
            pctEl.textContent = `${pct}%`;
          }
        );
        urlInput.value = res.url;
        lblEl.textContent = `✓ تم رفع الفيديو بنجاح (${(file.size / (1024 * 1024)).toFixed(1)} MB)`;
        statusEl.innerHTML = `<span class="badge badge--success">تم الرفع: ${esc(res.original_name || file.name)}</span>`;
        showToast(res.message, 'success');
      } catch (err) {
        lblEl.textContent = 'فشل رفع الفيديو';
        showToast(err.message, 'error');
      } finally {
        activeUploads = Math.max(0, activeUploads - 1);
        syncSubmitBtn();
      }
    });

    container.querySelector('#l-pdf-file')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 50 * 1024 * 1024) {
        showToast('حجم ملف الـ PDF يجب ألا يتجاوز 50 ميجابايت', 'error');
        return;
      }

      const wrap = container.querySelector('#pdf-upload-progress-wrap');
      const bar = container.querySelector('#pdf-upload-bar');
      const pctEl = container.querySelector('#pdf-upload-pct');
      const lblEl = container.querySelector('#pdf-upload-label');
      const statusEl = container.querySelector('#pdf-upload-status');
      const attachUrlInput = container.querySelector('#l-attach-url');
      const attachLabelInput = container.querySelector('#l-attach');

      wrap.hidden = false;
      bar.style.width = '0%';
      pctEl.textContent = '0%';
      lblEl.textContent = `جاري رفع: ${file.name}`;
      activeUploads += 1;
      syncSubmitBtn();

      try {
        const res = await uploadFileWithProgress(
          '/api/instructor/upload/pdf',
          file,
          'pdf',
          (pct) => {
            bar.style.width = `${pct}%`;
            pctEl.textContent = `${pct}%`;
          }
        );
        attachUrlInput.value = res.url;
        if (!attachLabelInput.value.trim()) {
          attachLabelInput.value = res.original_name || file.name;
        }
        lblEl.textContent = `✓ تم رفع الملزمة بنجاح (${(file.size / (1024 * 1024)).toFixed(2)} MB)`;
        statusEl.innerHTML = `<span class="badge badge--success">ملزمة PDF جاهزة: ${esc(res.original_name || file.name)}</span>`;
        showToast(res.message, 'success');
      } catch (err) {
        lblEl.textContent = 'فشل رفع ملف PDF';
        showToast(err.message, 'error');
      } finally {
        activeUploads = Math.max(0, activeUploads - 1);
        syncSubmitBtn();
      }
    });

    container.querySelector('#add-lesson-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (activeUploads > 0) {
        showToast('يرجى الانتظار حتى اكتمال رفع الملفات', 'error');
        return;
      }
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

    const openEditLessonModal = (lesson) => {
      const hasUploadedVideo = String(lesson.video_url || '').startsWith('/uploads/videos/');
      const hasAnyVideo = Boolean(String(lesson.video_url || '').trim());
      const hasRealPdf =
        String(lesson.attachment_url || '').startsWith('/uploads/pdfs/') ||
        /\.pdf(\?.*)?$/i.test(String(lesson.attachment_url || ''));

      openModal({
        title: `تعديل المحاضرة — ${lesson.title}`,
        large: true,
        contentHtml: `
          <form id="edit-lesson-form" class="form-grid">
            <div class="field">
              <label for="el-title">عنوان المحاضرة</label>
              <input class="input" id="el-title" name="title" required value="${esc(lesson.title)}" />
            </div>

            <div class="form-grid form-grid--2">
              <div class="field">
                <label for="el-dur">المدة (دقيقة)</label>
                <input class="input num" id="el-dur" name="duration_minutes" type="number" min="1" required value="${esc(lesson.duration_minutes)}" />
              </div>
              <div class="field">
                <label for="el-order">ترتيب المحاضرة في المنهج</label>
                <input class="input num" id="el-order" name="order_index" type="number" min="1" required value="${esc(lesson.order_index)}" />
              </div>
            </div>

            <!-- Video replace / keep / remove -->
            <div class="field">
              <label>فيديو المحاضرة (الاحتفاظ بالحالي أو الاستبدال بملف MP4/WebM أو رابط جديد)</label>
              <div class="upload-box">
                <div class="upload-box-row">
                  <div>
                    <strong style="display:block;font-size:0.86rem;">استبدال الفيديو بملف MP4 / WebM مباشر (حتى 500MB)</strong>
                    <span class="field-hint" id="edit-vid-status">
                      ${
                        hasUploadedVideo
                          ? '<span class="badge badge--emerald">فيديو MP4 مرفوع حالياً على السيرفر</span> سيتم الاحتفاظ به تلقائياً إذا لم ترفع ملفاً جديداً'
                          : hasAnyVideo
                          ? '<span class="badge badge--neutral">رابط فيديو خارجي حالي</span>'
                          : 'لا يوجد فيديو مرفق حالياً لهذه المحاضرة'
                      }
                    </span>
                  </div>
                  <div class="actions-row">
                    <label class="btn btn--secondary btn--sm" style="cursor:pointer;">
                      رفع فيديو جديد
                      <input type="file" id="el-video-file" accept="video/mp4,video/webm,video/ogg,.mp4,.webm,.ogg" hidden />
                    </label>
                    ${
                      hasAnyVideo
                        ? '<button type="button" class="btn btn--danger btn--sm" id="el-remove-video-btn">إزالة الفيديو</button>'
                        : ''
                    }
                  </div>
                </div>
                <div class="upload-progress-wrap" id="edit-vid-progress-wrap" hidden>
                  <div class="upload-progress-meta">
                    <span id="edit-vid-label">جاري رفع الفيديو الجديد...</span>
                    <span class="num" id="edit-vid-pct">0%</span>
                  </div>
                  <div class="progress-track">
                    <div class="progress-fill" id="edit-vid-bar" style="width:0%;"></div>
                  </div>
                </div>
              </div>
              <input class="input mono" id="el-video" name="video_url" style="margin-top:6px;" value="${esc(lesson.video_url || '')}" placeholder="رابط الفيديو: Bunny Stream / Vimeo / YouTube / أو اتركه كما هو" />
              <input type="hidden" id="el-remove-video" name="remove_video" value="false" />
            </div>

            <!-- PDF replace / keep / remove -->
            <div class="field">
              <label>ملزمة المحاضرة (PDF)</label>
              <div class="upload-box">
                <div class="upload-box-row">
                  <div>
                    <strong style="display:block;font-size:0.86rem;">استبدال أو إضافة ملف PDF (حتى 50MB)</strong>
                    <span class="field-hint" id="edit-pdf-status">
                      ${
                        hasRealPdf
                          ? `<span class="badge badge--success">ملزمة PDF مرفقة حالياً</span> <a href="${esc(lesson.attachment_url)}" target="_blank" rel="noopener" style="color:var(--brand-emerald);font-weight:700;text-decoration:underline;">معاينة الملف الحالي</a>`
                          : lesson.attachment_label
                          ? `ملخص نصي حالي: ${esc(lesson.attachment_label)}`
                          : 'لا يوجد ملف PDF مرفق حالياً'
                      }
                    </span>
                  </div>
                  <div class="actions-row">
                    <label class="btn btn--secondary btn--sm" style="cursor:pointer;">
                      رفع PDF جديد
                      <input type="file" id="el-pdf-file" accept="application/pdf,.pdf" hidden />
                    </label>
                    ${
                      hasRealPdf || lesson.attachment_url || lesson.attachment_label
                        ? '<button type="button" class="btn btn--danger btn--sm" id="el-remove-pdf-btn">إزالة PDF</button>'
                        : ''
                    }
                  </div>
                </div>
                <div class="upload-progress-wrap" id="edit-pdf-progress-wrap" hidden>
                  <div class="upload-progress-meta">
                    <span id="edit-pdf-label">جاري رفع ملف PDF الجديد...</span>
                    <span class="num" id="edit-pdf-pct">0%</span>
                  </div>
                  <div class="progress-track">
                    <div class="progress-fill" id="edit-pdf-bar" style="width:0%;"></div>
                  </div>
                </div>
              </div>
              <input type="hidden" id="el-attach-url" name="attachment_url" value="${esc(lesson.attachment_url || '')}" />
              <input type="hidden" id="el-remove-pdf" name="remove_attachment" value="false" />
              <input class="input" id="el-attach" name="attachment_label" style="margin-top:6px;" value="${esc(lesson.attachment_label || '')}" placeholder="اسم الملزمة الظاهر للطالب" />
            </div>

            <div class="field">
              <label for="el-summary">ملخص ونقاط المحاضرة</label>
              <textarea class="textarea" id="el-summary" name="summary" required>${esc(lesson.summary || '')}</textarea>
            </div>

            <label style="display:flex;align-items:center;gap:8px;font-size:0.88rem;cursor:pointer;">
              <input type="checkbox" name="is_free_preview" ${lesson.is_free_preview ? 'checked' : ''} />
              إتاحة هذه المحاضرة كمعاينة مجانية للزوار
            </label>

            <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px;">
              <button type="button" class="btn btn--secondary" id="el-cancel-btn">إلغاء</button>
              <button type="submit" class="btn btn--primary" id="el-save-btn">حفظ تعديلات المحاضرة</button>
            </div>
          </form>
        `,
        onMount(body, close) {
          let modalUploads = 0;
          const saveBtn = body.querySelector('#el-save-btn');
          const syncModalSave = () => {
            if (!saveBtn) return;
            saveBtn.disabled = modalUploads > 0;
            saveBtn.textContent = modalUploads > 0 ? 'جاري رفع الملفات...' : 'حفظ تعديلات المحاضرة';
          };

          body.querySelector('#el-cancel-btn')?.addEventListener('click', close);

          const videoInput = body.querySelector('#el-video');
          const removeVideoInput = body.querySelector('#el-remove-video');
          const videoStatus = body.querySelector('#edit-vid-status');

          videoInput?.addEventListener('input', () => {
            if (videoInput.value.trim()) removeVideoInput.value = 'false';
          });

          body.querySelector('#el-remove-video-btn')?.addEventListener('click', () => {
            videoInput.value = '';
            removeVideoInput.value = 'true';
            videoStatus.innerHTML =
              '<span class="badge badge--warn">سيتم إزالة الفيديو وحذفه من السيرفر عند الحفظ</span>';
          });

          body.querySelector('#el-video-file')?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 500 * 1024 * 1024) {
              showToast('حجم الفيديو يجب ألا يتجاوز 500 ميجابايت', 'error');
              return;
            }
            const wrap = body.querySelector('#edit-vid-progress-wrap');
            const bar = body.querySelector('#edit-vid-bar');
            const pctEl = body.querySelector('#edit-vid-pct');
            const lblEl = body.querySelector('#edit-vid-label');

            wrap.hidden = false;
            bar.style.width = '0%';
            pctEl.textContent = '0%';
            lblEl.textContent = `جاري رفع: ${file.name}`;
            modalUploads += 1;
            syncModalSave();

            try {
              const res = await uploadFileWithProgress(
                '/api/instructor/upload/video',
                file,
                'video',
                (pct) => {
                  bar.style.width = `${pct}%`;
                  pctEl.textContent = `${pct}%`;
                }
              );
              videoInput.value = res.url;
              removeVideoInput.value = 'false';
              lblEl.textContent = `✓ تم رفع الفيديو الجديد (${(file.size / (1024 * 1024)).toFixed(1)} MB)`;
              videoStatus.innerHTML = `<span class="badge badge--success">فيديو جديد جاهز للاستبدال: ${esc(res.original_name || file.name)}</span>`;
              showToast('تم رفع الفيديو الجديد — اضغط «حفظ تعديلات المحاضرة» للاعتماد', 'success');
            } catch (err) {
              lblEl.textContent = 'فشل رفع الفيديو';
              showToast(err.message, 'error');
            } finally {
              modalUploads = Math.max(0, modalUploads - 1);
              syncModalSave();
            }
          });

          const attachUrlInput = body.querySelector('#el-attach-url');
          const attachLabelInput = body.querySelector('#el-attach');
          const removePdfInput = body.querySelector('#el-remove-pdf');
          const pdfStatus = body.querySelector('#edit-pdf-status');

          body.querySelector('#el-remove-pdf-btn')?.addEventListener('click', () => {
            attachUrlInput.value = '';
            attachLabelInput.value = '';
            removePdfInput.value = 'true';
            pdfStatus.innerHTML =
              '<span class="badge badge--warn">سيتم إزالة ملف الـ PDF وحذفه من السيرفر عند الحفظ</span>';
          });

          body.querySelector('#el-pdf-file')?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 50 * 1024 * 1024) {
              showToast('حجم ملف الـ PDF يجب ألا يتجاوز 50 ميجابايت', 'error');
              return;
            }
            const wrap = body.querySelector('#edit-pdf-progress-wrap');
            const bar = body.querySelector('#edit-pdf-bar');
            const pctEl = body.querySelector('#edit-pdf-pct');
            const lblEl = body.querySelector('#edit-pdf-label');

            wrap.hidden = false;
            bar.style.width = '0%';
            pctEl.textContent = '0%';
            lblEl.textContent = `جاري رفع: ${file.name}`;
            modalUploads += 1;
            syncModalSave();

            try {
              const res = await uploadFileWithProgress(
                '/api/instructor/upload/pdf',
                file,
                'pdf',
                (pct) => {
                  bar.style.width = `${pct}%`;
                  pctEl.textContent = `${pct}%`;
                }
              );
              attachUrlInput.value = res.url;
              attachLabelInput.value = res.original_name || file.name;
              removePdfInput.value = 'false';
              lblEl.textContent = `✓ تم رفع ملف PDF الجديد (${(file.size / (1024 * 1024)).toFixed(2)} MB)`;
              pdfStatus.innerHTML = `<span class="badge badge--success">ملف PDF جديد جاهز للاستبدال: ${esc(res.original_name || file.name)}</span>`;
              showToast('تم رفع ملف PDF الجديد — اضغط «حفظ تعديلات المحاضرة» للاعتماد', 'success');
            } catch (err) {
              lblEl.textContent = 'فشل رفع ملف PDF';
              showToast(err.message, 'error');
            } finally {
              modalUploads = Math.max(0, modalUploads - 1);
              syncModalSave();
            }
          });

          body.querySelector('#edit-lesson-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (modalUploads > 0) {
              showToast('يرجى الانتظار حتى اكتمال رفع الملفات', 'error');
              return;
            }
            const form = e.currentTarget;
            const fd = new FormData(form);
            const payload = {
              title: fd.get('title'),
              summary: fd.get('summary'),
              duration_minutes: Number(fd.get('duration_minutes')) || lesson.duration_minutes,
              order_index: Number(fd.get('order_index')) || lesson.order_index,
              is_free_preview: form.querySelector('[name="is_free_preview"]').checked,
              video_url: fd.get('video_url'),
              attachment_url: fd.get('attachment_url'),
              attachment_label: fd.get('attachment_label'),
              remove_video: fd.get('remove_video') === 'true',
              remove_attachment: fd.get('remove_attachment') === 'true',
            };

            saveBtn.disabled = true;
            try {
              const res = await apiRequest(`/api/instructor/lessons/${lesson.id}`, {
                method: 'PUT',
                body: payload,
              });
              showToast(res.message || 'تم تحديث المحاضرة بنجاح', 'success');
              close();
              await loadManagedCourse(managingCourseId);
              await loadDashboard();
              draw();
            } catch (err) {
              showToast(err.message, 'error');
              saveBtn.disabled = false;
            }
          });
        },
      });
    };

    const openPreviewLessonModal = (lesson) => {
      const media = resolveInstructorMedia(lesson.video_url);
      const attachUrl = String(lesson.attachment_url || '').trim();
      const hasPdf =
        attachUrl.startsWith('/uploads/pdfs/') ||
        /\.pdf(\?.*)?$/i.test(attachUrl) ||
        /^https?:\/\//i.test(attachUrl);

      openModal({
        title: `معاينة المحاضرة ${lesson.order_index} — ${lesson.title}`,
        large: true,
        contentHtml: `
          <div class="video-shell" style="border-radius:12px;overflow:hidden;margin-bottom:16px;" oncontextmenu="return false;">
            ${
              media.type === 'video'
                ? `<video src="${esc(media.src)}" controls controlsList="nodownload" preload="metadata" playsinline style="width:100%;max-height:440px;background:#000;"></video>`
                : media.type === 'iframe'
                ? `<iframe src="${esc(media.src)}" title="${esc(lesson.title)}" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`
                : `
                  <div class="lecture-board">
                    <div>
                      <span class="lecture-board-tag">المحاضرة ${lesson.order_index} • ${lesson.duration_minutes} دقيقة</span>
                      <h3>${esc(lesson.title)}</h3>
                      <p>${esc(lesson.summary || 'لم يُرفع فيديو لهذه المحاضرة بعد — يظهر هنا ملخص المحاضرة.')}</p>
                    </div>
                  </div>
                `
            }
          </div>

          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:12px;">
            <div>
              <h4 style="font-size:1.12rem;margin-bottom:4px;">${esc(lesson.title)}</h4>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="badge badge--neutral">المدة: ${lesson.duration_minutes} دقيقة</span>
                ${lesson.is_free_preview ? '<span class="badge badge--gold">متاحة كمعاينة مجانية</span>' : '<span class="badge badge--emerald">للمشتركين</span>'}
              </div>
            </div>
            <div class="actions-row">
              ${
                hasPdf
                  ? `<a href="${esc(attachUrl)}" target="_blank" rel="noopener" class="btn btn--primary btn--sm">فتح ملف PDF (${esc(lesson.attachment_label || 'الملزمة')})</a>`
                  : ''
              }
              <button type="button" class="btn btn--secondary btn--sm" id="preview-edit-shortcut">تعديل المحاضرة</button>
            </div>
          </div>

          <div style="padding:14px 16px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border-subtle);line-height:1.75;color:var(--ink-secondary);font-size:0.9rem;">
            <strong style="display:block;color:var(--ink-primary);margin-bottom:4px;">ملخص المحاضرة:</strong>
            ${esc(lesson.summary || '—')}
          </div>
        `,
        onMount(body, close) {
          body.querySelector('#preview-edit-shortcut')?.addEventListener('click', () => {
            close();
            openEditLessonModal(lesson);
          });
        },
      });
    };

    container.querySelectorAll('[data-preview-lesson]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = (managedData?.lessons || []).find(
          (l) => l.id === Number(btn.dataset.previewLesson)
        );
        if (target) openPreviewLessonModal(target);
      });
    });

    container.querySelectorAll('[data-edit-lesson]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = (managedData?.lessons || []).find(
          (l) => l.id === Number(btn.dataset.editLesson)
        );
        if (target) openEditLessonModal(target);
      });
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
