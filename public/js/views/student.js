import { apiRequest } from '../api.js?v=3';
import { ACADEMIC_YEARS, DEPARTMENTS, state } from '../state.js?v=3';
import {
  esc,
  formatEGP,
  formatDate,
  paymentMethodBadge,
  paymentStatusBadge,
  openModal,
  openReceiptLightbox,
  renderLoading,
  showToast,
} from '../ui.js?v=3';

function isPdfAttachment(url) {
  const s = String(url || '').trim();
  return s.startsWith('/uploads/pdfs/') || /\.pdf(\?.*)?$/i.test(s) || /^https?:\/\//i.test(s);
}

function resolveLessonMedia(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return { type: 'board', src: '' };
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
  return { type: 'board', src: '' };
}

function openQuickStudyModal(courseId, courseTitle) {
  openModal({
    title: `قاعة المذاكرة — ${courseTitle}`,
    large: true,
    contentHtml: renderLoading('جاري تجهيز المحاضرات والملزمات...'),
    async onMount(body) {
      let data;
      try {
        data = await apiRequest(`/api/courses/${courseId}`);
      } catch (err) {
        body.innerHTML = `<div class="empty-state"><h3>تعذر فتح المقرر</h3><p>${esc(err.message)}</p></div>`;
        return;
      }

      const lessons = data.lessons || [];
      if (!lessons.length) {
        body.innerHTML = `<div class="empty-state"><h3>لا توجد محاضرات بعد</h3><p>سيتم رفع المحاضرات قريباً.</p></div>`;
        return;
      }

      let activeId = lessons[0].id;
      let wmTimer = null;

      const renderPlayer = () => {
        if (wmTimer) {
          clearInterval(wmTimer);
          wmTimer = null;
        }
        const active = lessons.find((l) => l.id === activeId) || lessons[0];
        const media = resolveLessonMedia(active.video_url);
        const watermarkOn = state.settings?.watermark_enabled !== 'false' && Boolean(state.user);
        const hasPdf = isPdfAttachment(active.attachment_url);

        body.innerHTML = `
          <div class="video-shell" id="student-modal-video-shell" oncontextmenu="return false;" style="border-radius:12px;overflow:hidden;margin-bottom:16px;">
            ${
              watermarkOn
                ? `
                  <div class="video-watermark" id="student-modal-watermark" style="top:14%;left:12%;">
                    <div>${esc(state.user.full_name)}${state.user.phone ? ` • ${esc(state.user.phone)}` : ''}</div>
                    <div class="mono" style="font-size:0.7rem;opacity:0.9;">${esc(state.user.email)}</div>
                  </div>
                `
                : ''
            }
            ${
              media.type === 'iframe'
                ? `<iframe src="${esc(media.src)}" title="${esc(active.title)}" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`
                : media.type === 'video'
                ? `<video src="${esc(media.src)}" controls controlsList="nodownload" playsinline preload="metadata" disablePictureInPicture disableRemotePlayback oncontextmenu="return false;"></video>`
                : `
                  <div class="lecture-board">
                    <div>
                      <span class="lecture-board-tag">المحاضرة ${active.order_index} • ${active.duration_minutes} دقيقة</span>
                      <h3>${esc(active.title)}</h3>
                      <p>${esc(active.summary)}</p>
                    </div>
                  </div>
                `
            }
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
            <div>
              <strong style="display:block;font-size:1rem;">${esc(active.title)}</strong>
              <small style="color:var(--ink-muted);">${active.duration_minutes} دقيقة</small>
            </div>
            <div class="actions-row">
              ${
                hasPdf
                  ? `
                    <a href="${esc(active.attachment_url)}" target="_blank" rel="noopener" class="btn btn--primary btn--sm">فتح الملزمة (PDF)</a>
                    <a href="${esc(active.attachment_url)}" download="${esc(active.attachment_label || 'handout.pdf')}" class="btn btn--secondary btn--sm">تحميل PDF</a>
                  `
                  : ''
              }
              <a href="#/course/${courseId}" class="btn btn--ghost btn--sm" id="student-open-full-course">صفحة المقرر الكاملة</a>
            </div>
          </div>

          <div class="lesson-list" style="max-height:220px;overflow-y:auto;">
            ${lessons
              .map(
                (l) => `
                <button type="button" class="lesson-item ${l.id === active.id ? 'is-active' : ''}" data-ql="${l.id}">
                  <div>
                    <strong style="display:block;font-size:0.86rem;">${l.order_index}. ${esc(l.title)}</strong>
                    <small style="color:var(--ink-muted);">${l.duration_minutes} دقيقة ${isPdfAttachment(l.attachment_url) ? '• ملزمة PDF' : ''}</small>
                  </div>
                  <span style="font-size:0.78rem;color:var(--brand-emerald);">${l.id === active.id ? 'يُعرض الآن' : 'تشغيل'}</span>
                </button>
              `
              )
              .join('')}
          </div>
        `;

        body.querySelectorAll('[data-ql]').forEach((btn) => {
          btn.addEventListener('click', () => {
            activeId = Number(btn.dataset.ql);
            renderPlayer();
          });
        });

        body.querySelector('#student-open-full-course')?.addEventListener('click', () => {
          document.getElementById('modal-close-btn')?.click();
        });

        const wm = body.querySelector('#student-modal-watermark');
        if (wm) {
          const pts = [
            { top: '12%', left: '10%' },
            { top: '72%', left: '52%' },
            { top: '18%', left: '55%' },
            { top: '70%', left: '12%' },
          ];
          let step = 0;
          wmTimer = setInterval(() => {
            if (!document.body.contains(wm)) {
              clearInterval(wmTimer);
              wmTimer = null;
              return;
            }
            step = (step + 1) % pts.length;
            wm.style.top = pts[step].top;
            wm.style.left = pts[step].left;
          }, 5500);
        }
      };

      renderPlayer();
    },
  });
}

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
          <a href="#/" class="btn btn--primary">تصفح مقررات وباقات جديدة</a>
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

        <div class="quick-redeem-card">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
              <span class="badge badge--emerald">تفعيل فوري</span>
              <strong style="font-family:var(--font-display);font-size:1.05rem;">معاك كود تفعيل؟</strong>
            </div>
            <p style="font-size:0.86rem;color:var(--ink-secondary);">
              أدخل كود التفعيل السريع (<span class="mono">AQL-XXXX-XXXX</span>) لتفعيل المقرر أو الباقة الكاملة فوراً في حسابك.
            </p>
          </div>
          <form id="student-quick-redeem-form" class="quick-redeem-form">
            <input
              class="input code-input"
              id="student-quick-code"
              name="code"
              placeholder="AQL-XXXX-XXXX"
              autocomplete="off"
              required
            />
            <button type="submit" class="btn btn--primary" id="student-quick-redeem-btn">تفعيل الكود فوراً</button>
          </form>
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

    container.querySelector('#student-quick-redeem-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const inputEl = container.querySelector('#student-quick-code');
      const btnEl = container.querySelector('#student-quick-redeem-btn');
      const codeVal = inputEl?.value?.trim() || '';
      if (!codeVal) return;

      btnEl.disabled = true;
      btnEl.textContent = 'جاري التفعيل...';
      try {
        const res = await apiRequest('/api/payments/redeem-code', {
          method: 'POST',
          body: { code: codeVal },
        });
        showToast(res.message, 'success');
        await loadData();
        activeTab = 'courses';
        draw();
      } catch (err) {
        showToast(err.message, 'error');
        btnEl.disabled = false;
        btnEl.textContent = 'تفعيل الكود فوراً';
      }
    });

    const panel = container.querySelector('#student-tab-panel');

    if (activeTab === 'courses') {
      if (!enrolledCourses.length) {
        panel.innerHTML = `
          <div class="empty-state">
            <h3>لم تشترك في أي مقرر بعد</h3>
            <p style="margin-bottom:16px;">تصفح مقررات فرقتك الدراسية أو معادلة كلية الأعمال واشترك بسهولة عبر فودافون كاش أو إنستا باي أو أدخل كود التفعيل أعلاه.</p>
            <a href="#/" class="btn btn--primary">استعراض دليل المقررات والباقات</a>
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
                      <button type="button" class="btn btn--secondary btn--sm" data-quick-study="${c.id}" data-quick-title="${esc(c.title)}">فيديو و PDF</button>
                      <a href="#/course/${c.id}" class="btn btn--primary btn--sm">متابعة المذاكرة</a>
                    </div>
                  </div>
                </article>
              `
              )
              .join('')}
          </div>
        `;

        panel.querySelectorAll('[data-quick-study]').forEach((btn) => {
          btn.addEventListener('click', () =>
            openQuickStudyModal(Number(btn.dataset.quickStudy), btn.dataset.quickTitle)
          );
        });
      }
    } else if (activeTab === 'payments') {
      if (!myPayments.length) {
        panel.innerHTML = `
          <div class="empty-state">
            <h3>لا توجد عمليات دفع مسجلة حتى الآن</h3>
            <p>عند اشتراكك في أي مقرر أو باقة عبر فودافون كاش أو إنستا باي ستظهر هنا حالة طلبك وإيصالك.</p>
          </div>
        `;
      } else {
        panel.innerHTML = `
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>المقرر / الباقة</th>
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
                        ${
                          p.bundle_id && p.bundle_title
                            ? `
                              <span class="badge badge--gold" style="margin-bottom:4px;">باقة مخفّضة</span>
                              <strong style="display:block;font-family:var(--font-display);">${esc(p.bundle_title)}</strong>
                            `
                            : `
                              <strong style="display:block;font-family:var(--font-display);">${esc(p.course_title)}</strong>
                              <small class="mono" style="color:var(--ink-muted);">${esc(p.course_code)}</small>
                            `
                        }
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
                            ? `<button type="button" class="receipt-thumb-btn" data-receipt="${esc(p.receipt_url)}" data-title="إيصال ${esc(p.bundle_title || p.course_title)}">عرض الإيصال</button>`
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
