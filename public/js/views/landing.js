import { apiRequest } from '../api.js?v=3';
import { COLLEGE_YEARS, DEPARTMENTS, state } from '../state.js?v=3';
import {
  esc,
  formatEGP,
  renderLoading,
  showToast,
  paymentMethodBadge,
  paymentStatusBadge,
} from '../ui.js?v=3';
import { openPaymentCheckoutModal } from './paymentModal.js?v=3';

const COLLEGE_DEPARTMENTS = DEPARTMENTS.filter(
  (d) => d !== 'معادلة كلية الأعمال' && d !== 'الشهادات المهنية وسوق العمل'
);

const YEAR_META = {
  'الفرقة الأولى': {
    num: '١',
    desc: 'مواد التأسيس: مبادئ المحاسبة المالية، الاقتصاد الجزئي، الإدارة، والرياضة المالية.',
  },
  'الفرقة الثانية': {
    num: '٢',
    desc: 'محاسبة الشركات، التكاليف، الاقتصاد الكلي، والسلوك التنظيمي والإحصاء التطبيقي.',
  },
  'الفرقة الثالثة': {
    num: '٣',
    desc: 'الإدارة المالية، التسويق الاستراتيجي، المحاسبة الإدارية، ونظم المعلومات الإدارية.',
  },
  'الفرقة الرابعة': {
    num: '٤',
    desc: 'المراجعة وتدقيق الحسابات، الضرائب، دراسات الجدوى، ومواد التخصص النهائية.',
  },
};

export async function renderLandingView(container) {
  let activePortal = null; // null (home 3 portals) | 'equivalence' | 'college' | 'certificates'
  let selectedYear = null; // null | 'الفرقة الأولى' .. 'الفرقة الرابعة'
  let selectedDept = 'الكل';
  let searchQuery = '';

  let cachedStats = { coursesCount: 0, bundlesCount: 0, studentsCount: 0, instructorsCount: 0, lessonsCount: 0 };
  let allCourses = [];
  let allBundles = [];

  container.innerHTML = renderLoading('جاري تجهيز أقسام منصة عقل...');

  const reloadCatalog = async () => {
    const data = await apiRequest('/api/courses');
    allCourses = data.courses || [];
    allBundles = data.bundles || [];
    if (data.stats) cachedStats = data.stats;
    if (data.settings) state.settings = data.settings;
  };

  try {
    await reloadCatalog();
  } catch (err) {
    container.innerHTML = `<div class="container section"><div class="empty-state"><h3>تعذر تحميل المقررات</h3><p>${esc(err.message)}</p></div></div>`;
    return;
  }

  const getEqCourses = () => allCourses.filter((c) => c.academic_year === 'معادلة كلية الأعمال');
  const getCollegeCourses = () => allCourses.filter((c) => COLLEGE_YEARS.includes(c.academic_year));
  const getProCourses = () => allCourses.filter((c) => c.academic_year === 'الشهادات المهنية');

  const renderCourseCard = (c) => {
    let ctaHtml = `<a href="#/course/${c.id}" class="btn btn--primary btn--sm">استعراض والاشتراك</a>`;
    if (c.is_enrolled) {
      ctaHtml = `<a href="#/course/${c.id}" class="btn btn--success btn--sm">ادخل للمذاكرة</a>`;
    } else if (c.latest_payment?.status === 'pending') {
      ctaHtml = `<a href="#/course/${c.id}" class="btn btn--secondary btn--sm">الإيصال قيد المراجعة</a>`;
    }

    return `
      <article class="course-card">
        <a href="#/course/${c.id}" class="course-thumb">
          <img src="${esc(c.cover_image)}" alt="${esc(c.title)}" loading="lazy" />
          <div class="course-thumb-badges">
            <span class="course-year-pill">${esc(c.academic_year)}</span>
            <span class="course-code-pill">${esc(c.code)}</span>
          </div>
        </a>
        <div class="course-body">
          <span class="course-dept">${esc(c.department)} • ${esc(c.semester)}</span>
          <h3 class="course-title"><a href="#/course/${c.id}">${esc(c.title)}</a></h3>
          <p class="course-desc">${esc(c.description)}</p>
          <div class="course-instructor">المحاضر: ${esc(c.instructor_name)}</div>
          <div class="course-meta-row num">
            <span>${c.lessons_count} محاضرات</span>
            <span>•</span>
            <span>${c.quizzes_count} أسئلة تدريبية</span>
            <span>•</span>
            <span>${c.students_count} طالب</span>
          </div>
          <div class="course-footer">
            <div class="course-price num">${formatEGP(c.price_egp)}</div>
            ${ctaHtml}
          </div>
        </div>
      </article>
    `;
  };

  const renderBundlesSection = (
    bundlesList,
    headingTitle = 'الباقات والعروض المميزة',
    headingSub = 'وفّر في رسوم الاشتراك واحصل على تفعيل كامل لمجموعة مقررات دفعة واحدة عبر فودافون كاش أو إنستا باي أو كود تفعيل سريع'
  ) => {
    if (!bundlesList || !bundlesList.length) return '';

    return `
      <div class="bundles-section-wrap" id="bundles-featured-section">
        <div class="section-head">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
              <span class="badge badge--gold">عروض التوفير</span>
              <h2>${esc(headingTitle)}</h2>
            </div>
            <p>${esc(headingSub)}</p>
          </div>
        </div>

        <div class="bundles-grid">
          ${bundlesList
            .map((b) => {
              const firstCourseId = b.courses?.[0]?.id;
              let actionBtnHtml = `<button type="button" class="btn btn--primary" data-buy-bundle="${b.id}">اشترك في الباقة</button>`;
              if (b.is_enrolled) {
                actionBtnHtml = firstCourseId
                  ? `<a href="#/course/${firstCourseId}" class="btn btn--success">✓ الباقة مُفعّلة — ابدأ المذاكرة</a>`
                  : `<span class="badge badge--success">✓ الباقة مُفعّلة بالكامل</span>`;
              } else if (b.latest_payment?.status === 'pending') {
                actionBtnHtml = `<button type="button" class="btn btn--secondary" disabled>إيصال الباقة قيد المراجعة</button>`;
              }

              return `
                <article class="bundle-card">
                  <div class="bundle-top-row">
                    <span class="badge badge--gold">${esc(b.category || 'باقة مجمّعة')}</span>
                    ${
                      b.savings_percent > 0
                        ? `<span class="savings-pill num">وفّر ${b.savings_percent}% (${formatEGP(b.savings_egp)})</span>`
                        : `<span class="badge badge--emerald num">${(b.courses || []).length} مقررات</span>`
                    }
                  </div>
                  <h3 class="bundle-title">${esc(b.title)}</h3>
                  ${b.description ? `<p class="bundle-desc">${esc(b.description)}</p>` : ''}
                  <ul class="bundle-courses-list">
                    ${(b.courses || [])
                      .map(
                        (c) => `
                        <li>
                          <span>✓ <a href="#/course/${c.id}" style="text-decoration:underline;text-underline-offset:3px;">${esc(c.title)}</a></span>
                          <span class="mono" style="font-size:0.76rem;color:var(--ink-muted);">${esc(c.code)}</span>
                        </li>
                      `
                      )
                      .join('')}
                  </ul>
                  <div class="bundle-footer">
                    <div class="bundle-price-block num">
                      ${
                        b.original_price > b.price
                          ? `<span class="price-old">${formatEGP(b.original_price)}</span>`
                          : ''
                      }
                      <span class="price-new">${formatEGP(b.price)}</span>
                    </div>
                    ${actionBtnHtml}
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  };

  const bindBundleButtons = (rootEl) => {
    rootEl.querySelectorAll('[data-buy-bundle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bundle = allBundles.find((x) => x.id === Number(btn.dataset.buyBundle));
        if (!bundle) return;
        openPaymentCheckoutModal({ ...bundle, isBundle: true }, async () => {
          try {
            await reloadCatalog();
            drawPortalContent();
          } catch {
            // ignore background refresh error
          }
        });
      });
    });
  };

  const renderBreadcrumb = (items, backLabel, onBackAction) => `
    <nav class="breadcrumb-bar" aria-label="مسار التنقل">
      <div class="breadcrumb-trail">
        ${items
          .map((item, idx) => {
            const isLast = idx === items.length - 1;
            const sep = idx > 0 ? '<span class="breadcrumb-sep">/</span>' : '';
            if (isLast) {
              return `${sep}<span class="breadcrumb-current">${esc(item.label)}</span>`;
            }
            return `${sep}<button type="button" class="breadcrumb-link" data-crumb="${esc(item.action)}">${esc(item.label)}</button>`;
          })
          .join('')}
      </div>
      <button type="button" class="btn btn--secondary btn--sm" id="portal-back-btn" data-back="${esc(onBackAction)}">
        ← ${esc(backLabel)}
      </button>
    </nav>
  `;

  const filterList = (list) => {
    const q = searchQuery.trim().toLowerCase();
    return list.filter((c) => {
      if (selectedDept !== 'الكل' && c.department !== selectedDept) return false;
      if (q) {
        const hay = `${c.title} ${c.code} ${c.description} ${c.instructor_name} ${c.department}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  };

  const drawPortalContent = () => {
    const slot = container.querySelector('#portals-dynamic-slot');
    if (!slot) return;

    const eqCourses = getEqCourses();
    const collegeCourses = getCollegeCourses();
    const proCourses = getProCourses();

    // 1) Home State: 3 Main Distinct Portal Cards + Featured Bundles Section
    if (!activePortal) {
      slot.innerHTML = `
        <div class="section-head">
          <div>
            <h2>اختر القسم المناسب لمسارك الدراسي</h2>
            <p>نظّمنا منصة عقل في ٣ بوابات واضحة ومستقلة للوصول السريع إلى موادك دون تشتيت</p>
          </div>
        </div>

        <div class="portals-grid">
          <button type="button" class="portal-card portal-card--gold" id="portal-card-equivalence" data-open-portal="equivalence">
            <div class="portal-card-top">
              <span class="badge badge--gold">ما قبل الكلية</span>
              <span class="badge badge--neutral num">${eqCourses.length} مواد معتمدة</span>
            </div>
            <h3>قسم معادلة كلية الأعمال</h3>
            <p>
              مسار تأهيل شامل لطلبة الدبلومات الفنية والمعاهد لاجتياز امتحان معادلة كلية الأعمال بنجاح عبر محاضرات مركزة وملزمات PDF وبنوك أسئلة.
            </p>
            <div class="portal-tags">
              <span class="portal-tag">اللغة الإنجليزية</span>
              <span class="portal-tag">الرياضة البحتة</span>
              <span class="portal-tag">السلوك التنظيمي</span>
              <span class="portal-tag">نظم ومعلومات</span>
            </div>
            <div class="portal-card-foot">
              <span class="field-hint">EQ-101 حتى EQ-104</span>
              <span class="portal-enter-label">دخول قسم المعادلة ←</span>
            </div>
          </button>

          <button type="button" class="portal-card" id="portal-card-college" data-open-portal="college">
            <div class="portal-card-top">
              <span class="badge badge--emerald">المرحلة الجامعية</span>
              <span class="badge badge--neutral num">${collegeCourses.length} مقررات جامعية</span>
            </div>
            <h3>قسم كلية التجارة والأعمال</h3>
            <p>
              جميع مقررات الكلية مقسّمة بوضوح على الفرق الدراسية الأربع مع التصفية حسب التخصص (المحاسبة، الإدارة، الاقتصاد، التمويل، التسويق).
            </p>
            <div class="portal-tags">
              <span class="portal-tag">الفرقة الأولى</span>
              <span class="portal-tag">الفرقة الثانية</span>
              <span class="portal-tag">الفرقة الثالثة</span>
              <span class="portal-tag">الفرقة الرابعة</span>
            </div>
            <div class="portal-card-foot">
              <span class="field-hint">٤ فرق دراسية • جميع الشعب</span>
              <span class="portal-enter-label">استعراض فرق الكلية ←</span>
            </div>
          </button>

          <button type="button" class="portal-card portal-card--navy" id="portal-card-certificates" data-open-portal="certificates">
            <div class="portal-card-top">
              <span class="badge badge--neutral">التأهيل لسوق العمل</span>
              <span class="badge badge--neutral num">${proCourses.length} برامج مهنية</span>
            </div>
            <h3>قسم الشهادات المهنية وسوق العمل</h3>
            <p>
              برامج تطبيقية تؤهلك لسوق العمل المحاسبي والمالي والشهادات الدولية المعتمدة بخبرة عملية على النماذج المالية وExcel والضرائب.
            </p>
            <div class="portal-tags">
              <span class="portal-tag">المحاسب المحترف PFA</span>
              <span class="portal-tag">التحليل المالي FMVA</span>
              <span class="portal-tag">تأسيس CMA</span>
            </div>
            <div class="portal-card-foot">
              <span class="field-hint">تطبيق عملي + اختبارات</span>
              <span class="portal-enter-label">دخول الشهادات المهنية ←</span>
            </div>
          </button>
        </div>

        ${renderBundlesSection(allBundles)}
      `;

      slot.querySelectorAll('[data-open-portal]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activePortal = btn.dataset.openPortal;
          selectedYear = null;
          selectedDept = 'الكل';
          searchQuery = '';
          drawPortalContent();
          container.querySelector('#portals-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });
      bindBundleButtons(slot);
      return;
    }

    // 2) Portal A: Equivalence Courses Only (EQ-101..EQ-104)
    if (activePortal === 'equivalence') {
      const filtered = filterList(eqCourses);
      const eqBundles = allBundles.filter((b) => b.category === 'معادلة كلية الأعمال');
      slot.innerHTML = `
        ${renderBreadcrumb(
          [
            { label: 'كل الأقسام', action: 'home' },
            { label: 'قسم معادلة كلية الأعمال (ما قبل الكلية)', action: 'equivalence' },
          ],
          'العودة لكل الأقسام',
          'home'
        )}

        <div class="section-head">
          <div>
            <h2>قسم معادلة كلية الأعمال (ما قبل الكلية)</h2>
            <p>المواد الأربع المقررة لاجتياز امتحان معادلة كلية الأعمال — شروحات مبسطة، ملزمات PDF، واختبارات تدريبية</p>
          </div>
          <div class="search-input-wrap">
            <input type="search" id="section-search" class="input" placeholder="ابحث داخل مواد المعادلة..." value="${esc(searchQuery)}" />
          </div>
        </div>

        <div class="courses-grid" id="catalog-grid">
          ${
            filtered.length
              ? filtered.map(renderCourseCard).join('')
              : `<div class="empty-state" style="grid-column:1 / -1;"><h3>لا توجد مواد مطابقة للبحث</h3><p>جرّب مسح نص البحث لعرض مواد المعادلة الأربع.</p></div>`
          }
        </div>

        ${renderBundlesSection(
          eqBundles,
          'باقة معادلة كلية الأعمال المخفّضة',
          'اشترك في مواد المعادلة الأربع معاً بإيصال واحد أو كود تفعيل واحد بسعر مخفّض'
        )}
      `;
      bindSectionCommonEvents();
      return;
    }

    // 3) Portal B (Level 1): College of Commerce & Business -> 4 Academic Year Cards
    if (activePortal === 'college' && !selectedYear) {
      const collegeBundles = allBundles.filter((b) => COLLEGE_YEARS.includes(b.category));
      slot.innerHTML = `
        ${renderBreadcrumb(
          [
            { label: 'كل الأقسام', action: 'home' },
            { label: 'كلية التجارة والأعمال', action: 'college' },
          ],
          'العودة لكل الأقسام',
          'home'
        )}

        <div class="section-head">
          <div>
            <h2>كلية التجارة والأعمال — اختر الفرقة الدراسية</h2>
            <p>اضغط على فرقتك الدراسية لاستعراض المقررات الخاصة بها مع إمكانية التصفية حسب القسم</p>
          </div>
        </div>

        <div class="years-grid">
          ${COLLEGE_YEARS.map((year) => {
            const count = collegeCourses.filter((c) => c.academic_year === year).length;
            const meta = YEAR_META[year] || { num: '•', desc: '' };
            return `
              <button type="button" class="year-card" data-select-year="${esc(year)}">
                <div style="display:flex;align-items:flex-start;gap:16px;">
                  <span class="year-num-badge">${meta.num}</span>
                  <div>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                      <h3 style="font-size:1.2rem;">${esc(year)}</h3>
                      <span class="badge badge--emerald num">${count} ${count === 1 ? 'مادة' : 'مواد'}</span>
                    </div>
                    <p style="font-size:0.86rem;color:var(--ink-secondary);">${esc(meta.desc)}</p>
                  </div>
                </div>
                <span class="portal-enter-label" style="flex-shrink:0;">دخول ←</span>
              </button>
            `;
          }).join('')}
        </div>

        ${renderBundlesSection(
          collegeBundles,
          'باقات الفرق الجامعية المخفّضة',
          'باقات مجمّعة لمواد الفرق الدراسية بتخفيض مباشر وتفعيل شامل'
        )}
      `;

      bindSectionCommonEvents();
      slot.querySelectorAll('[data-select-year]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedYear = btn.dataset.selectYear;
          selectedDept = 'الكل';
          searchQuery = '';
          drawPortalContent();
        });
      });
      return;
    }

    // 4) Portal B (Level 2): Specific College Academic Year Courses + Dept Filter + Search
    if (activePortal === 'college' && selectedYear) {
      const yearList = collegeCourses.filter((c) => c.academic_year === selectedYear);
      const filtered = filterList(yearList);
      const yearBundles = allBundles.filter((b) => b.category === selectedYear);
      slot.innerHTML = `
        ${renderBreadcrumb(
          [
            { label: 'كل الأقسام', action: 'home' },
            { label: 'كلية التجارة والأعمال', action: 'college' },
            { label: selectedYear, action: 'year' },
          ],
          'العودة لفرق الكلية',
          'college'
        )}

        <div class="section-head">
          <div>
            <h2>مقررات ${esc(selectedYear)} — كلية التجارة والأعمال</h2>
            <p>استعرض جميع مواد ${esc(selectedYear)} أو قم بتصفيتها حسب القسم والشعبة</p>
          </div>
        </div>

        <div class="filter-bar">
          <div class="filter-row">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <label for="dept-filter" style="font-family:var(--font-display);font-weight:700;font-size:0.86rem;color:var(--ink-secondary);">القسم:</label>
              <select id="dept-filter" class="select" style="width:auto;min-width:210px;padding:8px 12px;">
                <option value="الكل" ${selectedDept === 'الكل' ? 'selected' : ''}>جميع الأقسام</option>
                ${COLLEGE_DEPARTMENTS.map(
                  (d) => `<option value="${esc(d)}" ${selectedDept === d ? 'selected' : ''}>${esc(d)}</option>`
                ).join('')}
              </select>
            </div>

            <div class="search-input-wrap">
              <input type="search" id="section-search" class="input" placeholder="ابحث باسم المقرر أو الكود أو المحاضر..." value="${esc(searchQuery)}" />
            </div>

            <span class="field-hint num">المقررات المعروضة: ${filtered.length}</span>
          </div>
        </div>

        <div class="courses-grid" id="catalog-grid">
          ${
            filtered.length
              ? filtered.map(renderCourseCard).join('')
              : `<div class="empty-state" style="grid-column:1 / -1;"><h3>لا توجد مقررات مطابقة في ${esc(selectedYear)}</h3><p>جرّب اختيار «جميع الأقسام» أو مسح نص البحث.</p></div>`
          }
        </div>

        ${renderBundlesSection(yearBundles, `باقات ${selectedYear} المخفّضة`)}
      `;

      bindSectionCommonEvents();
      slot.querySelector('#dept-filter')?.addEventListener('change', (e) => {
        selectedDept = e.target.value;
        drawPortalContent();
      });
      return;
    }

    // 5) Portal C: Professional Certificates & Career Prep Only
    if (activePortal === 'certificates') {
      const filtered = filterList(proCourses);
      const certBundles = allBundles.filter(
        (b) => b.category === 'الشهادات المهنية' || b.category === 'الشهادات المهنية وسوق العمل'
      );
      slot.innerHTML = `
        ${renderBreadcrumb(
          [
            { label: 'كل الأقسام', action: 'home' },
            { label: 'الشهادات المهنية وسوق العمل', action: 'certificates' },
          ],
          'العودة لكل الأقسام',
          'home'
        )}

        <div class="section-head">
          <div>
            <h2>قسم الشهادات المهنية وسوق العمل</h2>
            <p>برامج عملية متخصصة لتأهيل طلبة وخريجي كلية التجارة والأعمال لسوق العمل والشهادات الدولية</p>
          </div>
          <div class="search-input-wrap">
            <input type="search" id="section-search" class="input" placeholder="ابحث في برامج الشهادات المهنية..." value="${esc(searchQuery)}" />
          </div>
        </div>

        <div class="courses-grid" id="catalog-grid">
          ${
            filtered.length
              ? filtered.map(renderCourseCard).join('')
              : `<div class="empty-state" style="grid-column:1 / -1;"><h3>لا توجد برامج مطابقة للبحث</h3><p>سيتم إضافة المزيد من كورسات الشهادات المهنية قريباً.</p></div>`
          }
        </div>

        ${renderBundlesSection(certBundles, 'باقات الشهادات المهنية وسوق العمل')}
      `;
      bindSectionCommonEvents();
    }
  };

  const navigateAction = (action) => {
    if (action === 'home') {
      activePortal = null;
      selectedYear = null;
      selectedDept = 'الكل';
      searchQuery = '';
      drawPortalContent();
    } else if (action === 'college') {
      activePortal = 'college';
      selectedYear = null;
      selectedDept = 'الكل';
      searchQuery = '';
      drawPortalContent();
    }
  };

  const bindSectionCommonEvents = () => {
    const slot = container.querySelector('#portals-dynamic-slot');
    if (!slot) return;

    slot.querySelectorAll('[data-crumb]').forEach((btn) => {
      btn.addEventListener('click', () => navigateAction(btn.dataset.crumb));
    });

    slot.querySelector('#portal-back-btn')?.addEventListener('click', (e) => {
      navigateAction(e.currentTarget.dataset.back);
    });

    bindBundleButtons(slot);

    const searchInput = slot.querySelector('#section-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        const pos = e.target.selectionStart;
        searchQuery = e.target.value;
        drawPortalContent();
        const nextInput = container.querySelector('#section-search');
        if (nextInput) {
          nextInput.focus();
          if (typeof pos === 'number') nextInput.setSelectionRange(pos, pos);
        }
      });
    }
  };

  container.innerHTML = `
    <section class="hero-section">
      <div class="container hero-grid">
        <div>
          <span class="hero-kicker">منصة عقل التعليمية — كلية الأعمال</span>
          <h1 class="hero-title">تفوّقك من المعادلة وحتى التخرج وسوق العمل يبدأ من هنا</h1>
          <p class="hero-subtitle">
            ثلاث بوابات تعليمية منظمة تجمع بين تأهيل معادلة كلية الأعمال، ومقررات الفرق الأربع لكلية التجارة والأعمال، وبرامج الشهادات المهنية — باشتراك مباشر عبر فودافون كاش وإنستا باي وأكواد التفعيل السريعة.
          </p>
          <div class="hero-cta">
            <button type="button" class="btn btn--primary btn--lg" id="hero-browse-btn">استعراض الأقسام والباقات</button>
            ${
              state.user
                ? `<a href="${state.user.role === 'admin' ? '#/admin' : state.user.role === 'instructor' ? '#/instructor' : '#/student'}" class="btn btn--secondary btn--lg">الانتقال إلى لوحتي</a>`
                : `<a href="#/auth" class="btn btn--secondary btn--lg">${state.demoMode ? 'دخول / تجربة المنصة' : 'تسجيل الدخول / حساب جديد'}</a>`
            }
          </div>
          <div class="hero-metrics num">
            <div class="hero-metric">
              <strong>٣ بوابات</strong>
              <span>معادلة • كلية • شهادات مهنية</span>
            </div>
            <div class="hero-metric">
              <strong>${cachedStats.coursesCount}+</strong>
              <span>مقررات وباقات مخفّضة</span>
            </div>
            <div class="hero-metric">
              <strong>${cachedStats.lessonsCount}+</strong>
              <span>محاضرة وملزمة PDF</span>
            </div>
          </div>
        </div>

        <div class="hero-media">
          <div class="hero-image-frame">
            <img src="/assets/hero_business_campus.jpg" alt="قاعة مذاكرة حديثة لطلبة كلية الأعمال — منصة عقل" />
          </div>
          <div class="hero-payment-strip">
            <span>وسائل الدفع والتفعيل الفوري:</span>
            <div class="payment-pills">
              <span class="pay-badge pay-badge--vf">فودافون كاش</span>
              <span class="pay-badge pay-badge--ip">إنستا باي — InstaPay</span>
              <span class="badge badge--emerald">كود تفعيل سريع</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section" id="portals-section">
      <div class="container" id="portals-dynamic-slot"></div>
    </section>
  `;

  container.querySelector('#hero-browse-btn')?.addEventListener('click', () => {
    container.querySelector('#portals-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  drawPortalContent();
}

export async function renderCourseDetailView(container, courseId) {
  container.innerHTML = renderLoading('جاري تحميل محتوى المقرر...');

  let courseData;
  try {
    courseData = await apiRequest(`/api/courses/${courseId}`);
    if (courseData.payment_settings) state.settings = courseData.payment_settings;
  } catch (err) {
    container.innerHTML = `<div class="container section"><div class="empty-state"><h3>تعذر فتح المقرر</h3><p>${esc(err.message)}</p><a href="#/" class="btn btn--secondary" style="margin-top:14px;">العودة للمقررات</a></div></div>`;
    return;
  }

  let { course, lessons } = courseData;
  let activeLessonId = lessons[0]?.id || null;
  let activeTab = 'lessons'; // 'lessons' | 'quiz'
  let quizQuestions = null;
  let quizResult = null;

  const draw = () => {
    const activeLesson = lessons.find((l) => l.id === activeLessonId) || lessons[0];

    const renderAccessCard = () => {
      if (course.is_enrolled) {
        return `
          <div class="card card-pad">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
              <span class="badge badge--success">اشتراكك مُفعّل</span>
              <strong class="num">${course.progress_percent}% مكتمل</strong>
            </div>
            <div class="progress-track" style="margin-bottom:14px;">
              <div class="progress-fill" style="width:${course.progress_percent}%;"></div>
            </div>
            <p class="field-hint" style="margin-bottom:14px;">
              أتممت ${course.completed_lessons} من ${lessons.length} محاضرات في هذا المقرر.
            </p>
            <button type="button" class="btn btn--primary btn--full" id="go-quiz-btn">
              ${activeTab === 'quiz' ? 'العودة للمحاضرات' : `ابدأ الاختبار التدريبي (${course.quizzes_count} أسئلة)`}
            </button>
          </div>
        `;
      }

      const lp = course.latest_payment;
      return `
        <div class="card card-pad">
          <div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:12px;">
            <span style="color:var(--ink-secondary);font-weight:700;">رسوم الاشتراك للمقرر</span>
            <span class="course-price num" style="font-size:1.45rem;color:var(--brand-emerald);">${formatEGP(course.price_egp)}</span>
          </div>

          ${
            lp?.status === 'pending'
              ? `
                <div style="padding:13px;border-radius:10px;background:var(--status-warn-bg);border:1px solid var(--status-warn-border);margin-bottom:14px;">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
                    ${paymentStatusBadge('pending')}
                    ${paymentMethodBadge(lp.method)}
                  </div>
                  <p style="font-size:0.84rem;color:var(--ink-primary);">
                    تم استلام إيصال التحويل المرجعي <span class="mono">${esc(lp.reference_code)}</span> وجاري مراجعته من إدارة منصة عقل لتفعيل المقرر.
                  </p>
                </div>
              `
              : lp?.status === 'rejected'
              ? `
                <div style="padding:13px;border-radius:10px;background:var(--status-danger-bg);border:1px solid var(--status-danger-border);margin-bottom:14px;">
                  <strong style="display:block;font-size:0.85rem;color:var(--status-danger);margin-bottom:4px;">تم رفض طلبك السابق:</strong>
                  <p style="font-size:0.83rem;color:var(--ink-primary);">${esc(lp.admin_note)}</p>
                </div>
                <button type="button" class="btn btn--primary btn--lg btn--full" id="enroll-pay-btn">إعادة الدفع عبر فودافون كاش أو إنستا باي</button>
                <button type="button" class="btn btn--secondary btn--full" id="enroll-code-btn" style="margin-top:8px;">تفعيل بكود سريع (AQL-XXXX)</button>
              `
              : `
                <button type="button" class="btn btn--primary btn--lg btn--full" id="enroll-pay-btn">
                  اشترك الآن (فودافون كاش / إنستا باي)
                </button>
                <button type="button" class="btn btn--secondary btn--full" id="enroll-code-btn" style="margin-top:8px;">
                  معاك كود تفعيل سريع؟ فعّل فوراً
                </button>
              `
          }

          <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border-subtle);font-size:0.83rem;color:var(--ink-secondary);display:grid;gap:6px;">
            <div>✓ وصول كامل لجميع المحاضرات والملخصات طوال الفصل الدراسي</div>
            <div>✓ اختبارات تدريبية محلولة مع شرح سبب كل إجابة</div>
            <div>✓ دفع مرن عبر فودافون كاش وإنستا باي أو كود تفعيل فوري</div>
          </div>
        </div>
      `;
    };

    const renderLessonPlayer = () => {
      if (!activeLesson) {
        return `<div class="empty-state"><h3>لم تُضف محاضرات بعد</h3><p>يعمل المحاضر على رفع محاضرات هذا المقرر قريباً.</p></div>`;
      }

      if (activeLesson.is_locked) {
        return `
          <div class="lesson-stage">
            <div class="video-shell">
              <span class="badge badge--gold" style="margin-bottom:12px;">محاضرة للمشتركين</span>
              <h3 style="color:#fff;font-size:1.35rem;margin-bottom:8px;">${esc(activeLesson.title)}</h3>
              <p style="color:rgba(255,255,255,0.78);max-width:46ch;margin-bottom:18px;">
                اشترك في المقرر عبر فودافون كاش أو إنستا باي لفتح جميع المحاضرات وملخصات المنهج والاختبارات التدريبية.
              </p>
              <button type="button" class="btn btn--primary" id="unlock-lesson-btn">فتح المقرر الآن — ${formatEGP(course.price_egp)}</button>
            </div>
          </div>
        `;
      }

      const resolveProtectedVideo = (rawUrl) => {
        const url = String(rawUrl || '').trim();
        if (!url) return { type: 'board', src: '' };

        // Direct MP4 / WebM / Ogg video with download disabled
        if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(url)) {
          return { type: 'video', src: url };
        }

        // Bunny Stream (iframe.mediadelivery.net/play|embed or video.bunnycdn.com/play)
        const bunnyMatch = url.match(
          /(?:iframe\.mediadelivery\.net|video\.bunnycdn\.com)\/(?:play|embed)\/([^/?#]+)\/([^/?#]+)/i
        );
        if (bunnyMatch) {
          return {
            type: 'iframe',
            src: `https://iframe.mediadelivery.net/embed/${bunnyMatch[1]}/${bunnyMatch[2]}?autoplay=false&preload=true&responsive=true`,
          };
        }

        // Vimeo (vimeo.com/{id} or vimeo.com/{id}/{hash} or player.vimeo.com/video/{id})
        const vimeoPlayer = url.match(/player\.vimeo\.com\/video\/(\d+)(?:\?([^#]+))?/i);
        if (vimeoPlayer) {
          const qs = vimeoPlayer[2] ? `${vimeoPlayer[2]}&dnt=1&title=0&byline=0&portrait=0` : 'dnt=1&title=0&byline=0&portrait=0';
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

        // YouTube (watch?v=, youtu.be/, embed/, shorts/) -> privacy-enhanced youtube-nocookie embed
        const ytMatch = url.match(
          /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i
        );
        if (ytMatch) {
          return {
            type: 'iframe',
            src: `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?rel=0&modestbranding=1`,
          };
        }

        // Cloudflare Stream
        if (url.includes('cloudflarestream.com')) {
          return { type: 'iframe', src: url };
        }

        return { type: 'board', src: '' };
      };

      const media = resolveProtectedVideo(activeLesson.video_url);
      const watermarkOn = state.settings?.watermark_enabled !== 'false' && Boolean(state.user);
      const wmName = state.user?.full_name || '';
      const wmPhone = state.user?.phone || '';
      const wmEmail = state.user?.email || '';

      return `
        <div class="lesson-stage">
          <div class="video-shell" id="protected-video-shell" oncontextmenu="return false;">
            ${
              watermarkOn
                ? `
                  <div class="video-watermark" id="dynamic-video-watermark" style="top:14%;left:12%;">
                    <div>${esc(wmName)}${wmPhone ? ` • ${esc(wmPhone)}` : ''}</div>
                    <div class="mono" style="font-size:0.7rem;opacity:0.9;">${esc(wmEmail)}</div>
                  </div>
                `
                : ''
            }
            ${
              media.type === 'iframe'
                ? `<iframe src="${esc(media.src)}" title="${esc(activeLesson.title)}" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`
                : media.type === 'video'
                ? `<video src="${esc(media.src)}" controls controlsList="nodownload noplaybackrate" playsinline preload="metadata" disablePictureInPicture disableRemotePlayback oncontextmenu="return false;"></video>`
                : `
                  <div class="lecture-board">
                    <div>
                      <span class="lecture-board-tag">المحاضرة ${activeLesson.order_index} • ${activeLesson.duration_minutes} دقيقة</span>
                      <h3>${esc(activeLesson.title)}</h3>
                      <p>${esc(activeLesson.summary)}</p>
                    </div>
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid rgba(255,255,255,0.14);padding-top:14px;flex-wrap:wrap;">
                      <span style="font-size:0.84rem;color:rgba(255,255,255,0.78);">المحاضر: ${esc(course.instructor_name)}</span>
                      <span style="font-size:0.84rem;color:#c5dfd6;">${esc(course.code)} — ${esc(course.academic_year)}</span>
                    </div>
                  </div>
                `
            }
          </div>
          <div class="lesson-stage-body">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:14px;">
              <div>
                <h2 style="font-size:1.25rem;margin-bottom:4px;">${esc(activeLesson.title)}</h2>
                <span class="field-hint">المدة المقدرة: ${activeLesson.duration_minutes} دقيقة ${activeLesson.is_free_preview ? '• معاينة مجانية' : ''}</span>
              </div>
              ${
                course.is_enrolled
                  ? `
                    <button type="button" class="btn ${activeLesson.is_completed ? 'btn--success' : 'btn--secondary'} btn--sm" id="toggle-complete-btn">
                      ${activeLesson.is_completed ? '✓ تم إتمام المحاضرة' : 'تحديد كمكتملة'}
                    </button>
                  `
                  : ''
              }
            </div>
            <p style="color:var(--ink-secondary);line-height:1.8;margin-bottom:16px;">${esc(activeLesson.summary)}</p>
            ${(() => {
              const attachUrl = String(activeLesson.attachment_url || '').trim();
              const isRealFile =
                attachUrl.startsWith('/uploads/pdfs/') ||
                /\.pdf(\?.*)?$/i.test(attachUrl) ||
                /^https?:\/\//i.test(attachUrl);
              if (!activeLesson.attachment_label && !isRealFile) return '';
              const label = activeLesson.attachment_label || 'ملزمة المحاضرة (PDF)';
              return `
                <div style="padding:12px 15px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                  <div>
                    <strong style="display:block;font-size:0.9rem;">مرفقات وملزمة المحاضرة</strong>
                    <small style="color:var(--ink-secondary);">${esc(label)}</small>
                  </div>
                  <div class="actions-row">
                    ${
                      isRealFile
                        ? `
                          <a href="${esc(attachUrl)}" target="_blank" rel="noopener" class="btn btn--primary btn--sm" id="open-pdf-btn">فتح الملزمة (PDF)</a>
                          <a href="${esc(attachUrl)}" download="${esc(label)}" class="btn btn--secondary btn--sm" id="download-pdf-btn">تحميل PDF</a>
                        `
                        : `<button type="button" class="btn btn--secondary btn--sm" id="download-sheet-btn">تحميل الملخص</button>`
                    }
                  </div>
                </div>
              `;
            })()}
          </div>
        </div>
      `;
    };

    const renderQuizArea = () => {
      if (!course.is_enrolled) {
        return `<div class="empty-state"><h3>الاختبار متاح للمشتركين فقط</h3><p>اشترك في المقرر لاختبار فهمك والحصول على تقييم فوري.</p></div>`;
      }
      if (!quizQuestions) {
        return renderLoading('جاري تحميل أسئلة الاختبار...');
      }
      if (!quizQuestions.length) {
        return `<div class="empty-state"><h3>لا توجد أسئلة مضافة بعد</h3><p>سيقوم المحاضر بإضافة بنك أسئلة قريباً.</p></div>`;
      }

      const resultMap = new Map((quizResult?.results || []).map((r) => [r.question_id, r]));

      return `
        <div>
          ${
            quizResult
              ? `
                <div class="card card-pad" style="margin-bottom:18px;background:var(--brand-emerald-soft);border-color:var(--brand-emerald-border);">
                  <h3 style="color:var(--brand-emerald);margin-bottom:4px;">نتيجتك في الاختبار: ${quizResult.score} من ${quizResult.total_questions} (${quizResult.percent}%)</h3>
                  <p style="font-size:0.9rem;color:var(--ink-secondary);">راجع الشرح أسفل كل سؤال لترسيخ المفاهيم قبل الامتحان.</p>
                </div>
              `
              : ''
          }
          <form id="course-quiz-form">
            ${quizQuestions
              .map((q, idx) => {
                const res = resultMap.get(q.id);
                const opts = [
                  ['a', q.option_a],
                  ['b', q.option_b],
                  ['c', q.option_c],
                  ['d', q.option_d],
                ];
                return `
                  <div class="quiz-card">
                    <h4 style="font-size:1rem;">س${idx + 1}: ${esc(q.question)}</h4>
                    <div class="quiz-options">
                      ${opts
                        .map(([key, label]) => {
                          let cls = '';
                          if (res) {
                            if (key === res.correct_option) cls = 'is-correct';
                            else if (key === res.selected_option && !res.is_correct) cls = 'is-wrong';
                          }
                          return `
                            <label class="quiz-option ${cls}">
                              <input type="radio" name="q_${q.id}" value="${key}" ${res?.selected_option === key ? 'checked' : ''} />
                              <span>${esc(label)}</span>
                            </label>
                          `;
                        })
                        .join('')}
                    </div>
                    ${
                      res && res.explanation
                        ? `<p style="margin-top:12px;font-size:0.86rem;color:var(--brand-emerald);font-weight:600;">الشرح: ${esc(res.explanation)}</p>`
                        : ''
                    }
                  </div>
                `;
              })
              .join('')}
            <button type="submit" class="btn btn--primary btn--lg">تصحيح الاختبار وعرض النتيجة</button>
          </form>
        </div>
      `;
    };

    container.innerHTML = `
      <section class="course-detail-head">
        <div class="container">
          <div style="margin-bottom:14px;">
            <a href="#/" class="btn btn--ghost btn--sm">← العودة لجميع المقررات</a>
          </div>
          <div class="course-detail-grid">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
                <span class="badge badge--emerald">${esc(course.academic_year)}</span>
                <span class="badge badge--gold">${esc(course.department)}</span>
                <span class="badge badge--neutral mono">${esc(course.code)}</span>
              </div>
              <h1 style="font-size:clamp(1.6rem,2.6vw,2.2rem);margin-bottom:10px;">${esc(course.title)}</h1>
              <p style="color:var(--ink-secondary);margin-bottom:16px;max-width:64ch;">${esc(course.description)}</p>
              <div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap;font-size:0.88rem;color:var(--ink-secondary);">
                <strong>المحاضر: ${esc(course.instructor_name)}</strong>
                <span>•</span>
                <span>${lessons.length} محاضرات</span>
                <span>•</span>
                <span>${course.students_count} طالب مسجل</span>
              </div>
            </div>
            <div>${renderAccessCard()}</div>
          </div>
        </div>
      </section>

      <section class="section" style="padding-top:24px;">
        <div class="container">
          <div class="tabs">
            <button type="button" class="tab-btn ${activeTab === 'lessons' ? 'is-active' : ''}" id="tab-lessons-btn">
              المحاضرات والملخصات <span class="tab-count">${lessons.length}</span>
            </button>
            <button type="button" class="tab-btn ${activeTab === 'quiz' ? 'is-active' : ''}" id="tab-quiz-btn">
              الاختبار التدريبي <span class="tab-count">${course.quizzes_count}</span>
            </button>
          </div>

          ${
            activeTab === 'lessons'
              ? `
                <div class="player-grid">
                  <div>${renderLessonPlayer()}</div>
                  <aside class="card card-pad">
                    <h3 style="font-size:1.05rem;margin-bottom:14px;">منهج المقرر (${lessons.length} محاضرات)</h3>
                    <div class="lesson-list">
                      ${lessons
                        .map(
                          (l) => `
                          <button type="button" class="lesson-item ${l.id === activeLesson?.id ? 'is-active' : ''} ${l.is_locked ? 'is-locked' : ''} ${l.is_completed ? 'is-completed' : ''}" data-lesson-id="${l.id}">
                            <div style="display:flex;align-items:center;gap:10px;">
                              <span class="lesson-num">${l.is_completed ? '✓' : l.order_index}</span>
                              <div>
                                <strong style="display:block;font-size:0.88rem;font-family:var(--font-display);">${esc(l.title)}</strong>
                                <small style="color:var(--ink-muted);font-size:0.78rem;">${l.duration_minutes} دقيقة ${l.is_free_preview ? '• معاينة مجانية' : ''}</small>
                              </div>
                            </div>
                            <span style="font-size:0.78rem;color:var(--ink-muted);">${l.is_locked ? 'مغلق' : 'متاح'}</span>
                          </button>
                        `
                        )
                        .join('')}
                    </div>
                  </aside>
                </div>
              `
              : renderQuizArea()
          }
        </div>
      </section>
    `;

    // Bindings
    const openCheckout = () =>
      openPaymentCheckoutModal(course, () => renderCourseDetailView(container, courseId));

    container.querySelector('#enroll-pay-btn')?.addEventListener('click', openCheckout);
    container.querySelector('#unlock-lesson-btn')?.addEventListener('click', openCheckout);
    container.querySelector('#enroll-code-btn')?.addEventListener('click', () =>
      openPaymentCheckoutModal(course, () => renderCourseDetailView(container, courseId), 'activation_code')
    );

    container.querySelector('#tab-lessons-btn')?.addEventListener('click', () => {
      activeTab = 'lessons';
      draw();
    });

    const loadAndShowQuiz = async () => {
      activeTab = 'quiz';
      draw();
      if (course.is_enrolled && !quizQuestions) {
        try {
          const data = await apiRequest(`/api/courses/${courseId}/quiz`);
          quizQuestions = data.questions || [];
          draw();
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    };

    container.querySelector('#tab-quiz-btn')?.addEventListener('click', loadAndShowQuiz);
    container.querySelector('#go-quiz-btn')?.addEventListener('click', () => {
      if (activeTab === 'quiz') {
        activeTab = 'lessons';
        draw();
      } else {
        loadAndShowQuiz();
      }
    });

    container.querySelectorAll('[data-lesson-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeLessonId = Number(btn.dataset.lessonId);
        draw();
      });
    });

    container.querySelector('#toggle-complete-btn')?.addEventListener('click', async () => {
      if (!activeLesson) return;
      try {
        const res = await apiRequest(
          `/api/courses/${courseId}/lessons/${activeLesson.id}/toggle-progress`,
          { method: 'POST' }
        );
        activeLesson.is_completed = res.completed;
        const doneCount = lessons.filter((l) => l.is_completed).length;
        course.completed_lessons = doneCount;
        course.progress_percent = lessons.length ? Math.round((doneCount / lessons.length) * 100) : 0;
        showToast(res.completed ? 'أحسنت! تم تسجيل إتمام المحاضرة' : 'تم إلغاء تحديد المحاضرة', 'success');
        draw();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#download-sheet-btn')?.addEventListener('click', () => {
      if (!activeLesson) return;
      const content = `منصة عقل التعليمية — كلية الأعمال\nالمقرر: ${course.title} (${course.code})\nالمحاضر: ${course.instructor_name}\nالمحاضرة ${activeLesson.order_index}: ${activeLesson.title}\n\nملخص المحاضرة:\n${activeLesson.summary}\n`;
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${course.code}-lesson-${activeLesson.order_index}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('تم تحميل ملخص المحاضرة', 'success');
    });

    container.querySelector('#course-quiz-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const answers = {};
      for (const q of quizQuestions || []) {
        answers[q.id] = fd.get(`q_${q.id}`) || '';
      }
      try {
        quizResult = await apiRequest(`/api/courses/${courseId}/quiz/submit`, {
          method: 'POST',
          body: { answers },
        });
        showToast(`حصلت على ${quizResult.score} من ${quizResult.total_questions}`, 'success');
        draw();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Deter context menu on lecture player & animate moving student watermark
    const shell = container.querySelector('#protected-video-shell');
    if (shell) {
      shell.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    if (window.__aqlWatermarkTimer) {
      clearInterval(window.__aqlWatermarkTimer);
      window.__aqlWatermarkTimer = null;
    }
    const wm = container.querySelector('#dynamic-video-watermark');
    if (wm) {
      const positions = [
        { top: '12%', left: '10%' },
        { top: '74%', left: '54%' },
        { top: '18%', left: '58%' },
        { top: '72%', left: '12%' },
        { top: '44%', left: '34%' },
      ];
      let step = 0;
      window.__aqlWatermarkTimer = setInterval(() => {
        if (!document.body.contains(wm)) {
          clearInterval(window.__aqlWatermarkTimer);
          window.__aqlWatermarkTimer = null;
          return;
        }
        step = (step + 1) % positions.length;
        wm.style.top = positions[step].top;
        wm.style.left = positions[step].left;
      }, 5500);
    }
  };

  draw();
}
