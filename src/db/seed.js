const { getDb } = require('./database');
const { hashPassword } = require('../utils/password');
const { ensureDemoReceipt } = require('../utils/uploads');

function seedIfEmpty(force = false) {
  const db = getDb();

  const existingUsers = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (existingUsers > 0 && !force) {
    ensureDefaultSettings(db);
    ensureEquivalenceCourses(db);
    ensureProfessionalCourses(db);
    ensureDefaultBundles(db);
    return false;
  }

  ensureDefaultSettings(db);

  if (existingUsers > 0 && force) {
    ensureEquivalenceCourses(db);
    ensureProfessionalCourses(db);
    ensureDefaultBundles(db);
    return false;
  }

  const insertUser = db.prepare(`
    INSERT INTO users (full_name, email, phone, password_hash, role, academic_year, department, bio, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const adminId = insertUser.run(
    'أ. محمود الشريف',
    'admin@aql.edu.eg',
    '01009998877',
    hashPassword('Admin@123'),
    'admin',
    '',
    'الإدارة الأكاديمية والمالية',
    'مدير منصة عقل التعليمية والمسؤول عن مراجعة اشتراكات فودافون كاش وإنستا باي.'
  ).lastInsertRowid;

  const drKarimId = insertUser.run(
    'د. كريم عبد الرحمن',
    'dr.karim@aql.edu.eg',
    '01012345678',
    hashPassword('Teacher@123'),
    'instructor',
    '',
    'المحاسبة والتمويل',
    'أستاذ المحاسبة المالية والإدارية بكلية الأعمال — خبرة ١٢ عاماً في تبسيط المعايير المحاسبية والتمويل المؤسسي.'
  ).lastInsertRowid;

  const drNadiaId = insertUser.run(
    'د. نادية المنصوري',
    'dr.nadia@aql.edu.eg',
    '01098765432',
    hashPassword('Teacher@123'),
    'instructor',
    '',
    'إدارة الأعمال والاقتصاد',
    'أستاذة الاقتصاد الإداري واستراتيجيات التسويق الرقمي لطلبة كلية الأعمال والشعبة الإنجليزية.'
  ).lastInsertRowid;

  const studentAhmedId = insertUser.run(
    'أحمد طارق محمود',
    'student@aql.edu.eg',
    '01023456789',
    hashPassword('Student@123'),
    'student',
    'الفرقة الثانية',
    'المحاسبة',
    'طالب بالفرقة الثانية — قسم المحاسبة'
  ).lastInsertRowid;

  const studentSalmaId = insertUser.run(
    'سلمى هشام فؤاد',
    'salma@aql.edu.eg',
    '01065432109',
    hashPassword('Student@123'),
    'student',
    'الفرقة الثالثة',
    'التمويل والاستثمار',
    'طالبة بالفرقة الثالثة — قسم التمويل والاستثمار'
  ).lastInsertRowid;

  const studentOmarId = insertUser.run(
    'عمر خالد السعيد',
    'omar@aql.edu.eg',
    '01122334455',
    hashPassword('Student@123'),
    'student',
    'الفرقة الأولى',
    'الشعبة العامة',
    'طالب بالفرقة الأولى — كلية الأعمال'
  ).lastInsertRowid;

  const insertCourse = db.prepare(`
    INSERT INTO courses (title, code, description, instructor_id, academic_year, department, semester, price_egp, cover_image, is_published)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const c1 = insertCourse.run(
    'مبادئ المحاسبة المالية (١)',
    'ACC-101',
    'شرح متكامل للدورة المحاسبية من قيود اليومية والترحيل لدفتر الأستاذ وحتى ميزان المراجعة وإعداد القوائم المالية الختامية مع تطبيقات عملية ونماذج امتحانات كلية الأعمال.',
    drKarimId,
    'الفرقة الأولى',
    'المحاسبة',
    'الفصل الدراسي الأول',
    180,
    '/assets/course_accounting_cover.jpg'
  ).lastInsertRowid;

  const c2 = insertCourse.run(
    'الاقتصاد الجزئي وتحليل الأسواق',
    'ECO-102',
    'فهم عميق لقوانين العرض والطلب، مرونة الأسعار، نظرية سلوك المستهلك وتوازن المنشأة في المنافسة الكاملة والاحتكار مع رسوم بيانية ومسائل محلولة.',
    drNadiaId,
    'الفرقة الأولى',
    'الاقتصاد',
    'الفصل الدراسي الأول',
    160,
    '/assets/course_management_cover.jpg'
  ).lastInsertRowid;

  const c3 = insertCourse.run(
    'محاسبة الشركات المساهمة والأشخاص',
    'ACC-204',
    'المعالجة المحاسبية لتكوين الشركات، توزيع الأرباح والخسائر، انضمام وانفصال الشركاء، وإصدار الأسهم والسندات وفق المعايير المصرية الحديثة.',
    drKarimId,
    'الفرقة الثانية',
    'المحاسبة',
    'الفصل الدراسي الأول',
    220,
    '/assets/course_accounting_cover.jpg'
  ).lastInsertRowid;

  const c4 = insertCourse.run(
    'الإدارة المالية والتحليل المالي للشركات',
    'FIN-301',
    'تحليل النسب المالية، القيمة الزمنية للنقود، تقييم المشروعات الرأسمالية (NPV و IRR)، وهيكل رأس المال مع حالات عملية من البورصة المصرية.',
    drKarimId,
    'الفرقة الثالثة',
    'التمويل والاستثمار',
    'الفصل الدراسي الأول',
    260,
    '/assets/course_finance_cover.jpg'
  ).lastInsertRowid;

  const c5 = insertCourse.run(
    'إدارة التسويق الاستراتيجي وبحوث السوق',
    'MKT-302',
    'تجزئة الأسواق والاستهداف والتموضع (STP)، المزيج التسويقي الحديث، سلوك المستهلك المصري، وبناء خطط تسويقية عملية قابلة للتطبيق.',
    drNadiaId,
    'الفرقة الثالثة',
    'التسويق',
    'الفصل الدراسي الثاني',
    210,
    '/assets/course_marketing_cover.jpg'
  ).lastInsertRowid;

  const c6 = insertCourse.run(
    'المراجعة وتدقيق الحسابات المتقدم',
    'ACC-405',
    'معايير المراجعة الدولية والمصرية، تقييم نظام الرقابة الداخلية، أدلة الإثبات، وإعداد تقرير مراقب الحسابات مع مراجعات نهائية شاملة لطلبة التخرج.',
    drKarimId,
    'الفرقة الرابعة',
    'المحاسبة',
    'الفصل الدراسي الثاني',
    290,
    '/assets/course_finance_cover.jpg'
  ).lastInsertRowid;

  const insertLesson = db.prepare(`
    INSERT INTO lessons (course_id, title, summary, video_url, attachment_label, attachment_url, duration_minutes, order_index, is_free_preview)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Lessons for Course 1 (ACC-101)
  const c1l1 = insertLesson.run(
    c1,
    'المعادلة المحاسبية وتصنيف الحسابات (الأصول، الالتزامات، حقوق الملكية)',
    'نستعرض في هذه المحاضرة حجر الأساس للمحاسبة المالية: المعادلة المحاسبية (الأصول = الالتزامات + حقوق الملكية)، والفرق بين الحسابات المدينة والدائنة، وكيفية تحليل أثر كل عملية مالية على توازن الميزانية.',
    'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
    'ملخص المحاضرة الأولى — المعادلة المحاسبية (PDF)',
    '#summary-acc101-1',
    38,
    1,
    1
  ).lastInsertRowid;

  insertLesson.run(
    c1,
    'تسجيل قيود اليومية والترحيل إلى دفتر الأستاذ العام',
    'تطبيق عملي خطوة بخطوة على تسجيل المشتريات والمبيعات والمصروفات والإيرادات في دفتر اليومية، ثم ترحيلها إلى حسابات الأستاذ (حرف T) وترصيد الحسابات بدقة.',
    '',
    'تمارين محلولة على قيود اليومية',
    '#summary-acc101-2',
    45,
    2,
    0
  );

  insertLesson.run(
    c1,
    'ميزان المراجعة والتسويات الجردية',
    'كيفية إعداد ميزان المراجعة قبل وبعد التسويات، معالجة المقدمات والمستحقات، والإهلاك السنوي للأصول الثابتة بطريقة القسط الثابت والمتناقص.',
    '',
    'شيت التسويات الجردية الشامل',
    '#summary-acc101-3',
    52,
    3,
    0
  );

  insertLesson.run(
    c1,
    'إعداد قائمة الدخل وقائمة المركز المالي (حل امتحان سابق)',
    'ورشة عملية كاملة لإعداد قائمة الدخل وقائمة التغير في حقوق الملكية والميزانية العمومية انطلاقاً من أرصدة امتحان كلية الأعمال للعام السابق.',
    '',
    'نموذج امتحان نهائي محلول',
    '#summary-acc101-4',
    55,
    4,
    0
  );

  // Lessons for Course 2 (ECO-102)
  insertLesson.run(
    c2,
    'قانون الطلب والعرض وتوازن السوق',
    'الفرق بين التغير في الكمية المطلوبة والتغير في الطلب، ومحددات انتقال منحنيات العرض والطلب وتأثيرها على السعر التوازني.',
    '',
    'رسوم بيانية ملخصة للفصل الأول',
    '#summary-eco102-1',
    40,
    1,
    1
  );
  insertLesson.run(
    c2,
    'مرونة الطلب السعرية والدخلية والتقاطعية',
    'حساب معامل المرونة السعرية وعلاقته المباشرة بالإيراد الكلي للمنشأة، والتمييز بين السلع الضرورية والكمالية والبديلة والمكملة.',
    '',
    'مسائل المرونة المحلولة',
    '#summary-eco102-2',
    44,
    2,
    0
  );
  insertLesson.run(
    c2,
    'تكاليف الإنتاج في الأجل القصير والطويل',
    'تحليل التكاليف الثابتة والمتغيرة والمتوسطة والحدية، ومنحنيات السواء وتوازن المنتج لتحقيق أقصى ربح.',
    '',
    'ملخص قوانين التكاليف',
    '#summary-eco102-3',
    48,
    3,
    0
  );

  // Lessons for Course 3 (ACC-204)
  const c3l1 = insertLesson.run(
    c3,
    'تكوين شركات التضامن وتقديم حصص الشركاء',
    'المعالجة المحاسبية لتقديم رأس المال نقداً أو عيناً أو في صورة أصول والتزامات منشأة قائمة مع حساب الشهرة أو احتياطي تضخم الأصول.',
    '',
    'ملزمة شركات الأشخاص — الجزء الأول',
    '#summary-acc204-1',
    46,
    1,
    1
  ).lastInsertRowid;

  const c3l2 = insertLesson.run(
    c3,
    'حساب توزيع الأرباح والخسائر وجاري الشركاء',
    'معالجة فائدة رأس المال، مكافأة الشريك المدير، وفائدة المسحوبات وإعداد جدول التوزيع وقيود الإقفال.',
    '',
    'تمارين توزيع الأرباح',
    '#summary-acc204-2',
    50,
    2,
    0
  ).lastInsertRowid;

  insertLesson.run(
    c3,
    'إصدار الأسهم في الشركات المساهمة وتحصيلها على أقساط',
    'القيود المحاسبية للاكتتاب في الأسهم العادية والممتازة، معالجة زيادة الاكتتاب ورد الزيادة أو التخصيص النسبي، والتأخر في سداد الأقساط.',
    '',
    'ملخص الشركات المساهمة',
    '#summary-acc204-3',
    54,
    3,
    0
  );

  // Lessons for Course 4 (FIN-301)
  const c4l1 = insertLesson.run(
    c4,
    'التحليل المالي باستخدام النسب المالية (السيولة والربحية والمديونية)',
    'قراءة القوائم المالية الحقيقية للشركات المقيدة بالبورصة وحساب نسب التداول، السريعة، العائد على حقوق الملكية ROE، ومعدل دوران الأصول.',
    '',
    'دليل النسب المالية — تطبيق عملي',
    '#summary-fin301-1',
    48,
    1,
    1
  ).lastInsertRowid;

  insertLesson.run(
    c4,
    'القيمة الزمنية للنقود (TVM) والدفعات المتساوية',
    'حساب القيمة الحالية والمستقبلية للمبالغ المفردة والدفعات العادية والفورية واستخدامها في تسعير السندات والقروض.',
    '',
    'جدول معاملات الفائدة المركبة',
    '#summary-fin301-2',
    52,
    2,
    0
  );

  insertLesson.run(
    c4,
    'الموازنة الرأسمالية ومعايير تقييم المشروعات (NPV & IRR)',
    'تقدير التدفقات النقدية الداخلة والخارجة واتخاذ قرار قبول أو رفض المشروعات الاستثمارية باستخدام صافي القيمة الحالية ومعدل العائد الداخلي.',
    '',
    'حالات عملية لتقييم المشروعات',
    '#summary-fin301-3',
    58,
    3,
    0
  );

  // Lessons for Course 5 (MKT-302)
  insertLesson.run(
    c5,
    'استراتيجية STP: التجزئة والاستهداف والتموضع الذهني',
    'كيف تقسم الشركات السوق المصري إلى شرائح واضحة وتبني ميزة تنافسية راسخة في ذهن العميل المستهدف.',
    '',
    'دراسات حالة من السوق المصري',
    '#summary-mkt302-1',
    42,
    1,
    1
  );
  insertLesson.run(
    c5,
    'المزيج التسويقي المتكامل واستراتيجيات التسعير',
    'استراتيجيات تسعير الكشط والاختراق والتسعير النفسي وإدارة دورة حياة المنتج.',
    '',
    'ملخص استراتيجيات التسعير',
    '#summary-mkt302-2',
    45,
    2,
    0
  );

  // Lessons for Course 6 (ACC-405)
  insertLesson.run(
    c6,
    'إطار المراجعة الحديثة ومعايير الاستقلالية المهنية',
    'الفرق بين المراجعة الداخلية والخارجية، مسؤولية مراقب الحسابات تجاه الغش والخطأ، والتخطيط المبدئي لعملية المراجعة.',
    '',
    'ملخص معايير المراجعة المصرية',
    '#summary-acc405-1',
    50,
    1,
    1
  );
  insertLesson.run(
    c6,
    'أنواع تقارير مراقب الحسابات (النظيف، المتحفظ، العكسي، الامتناع)',
    'الحالات العملية التي تحدد نوع الرأي المهني لمراقب الحسابات مع صياغة فقرات التحفظ ولفت الانتباه.',
    '',
    'نماذج تقارير المراجعة',
    '#summary-acc405-2',
    56,
    2,
    0
  );

  // Quizzes
  const insertQuiz = db.prepare(`
    INSERT INTO quizzes (course_id, question, option_a, option_b, option_c, option_d, correct_option, explanation)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertQuiz.run(
    c1,
    'إذا بلغت إجمالي أصول منشأة ٥٠٠,٠٠٠ ج.م والالتزامات ١٨٠,٠٠٠ ج.م، فكم تبلغ حقوق الملكية؟',
    '٦٨٠,٠٠٠ ج.م',
    '٣٢٠,٠٠٠ ج.م',
    '١٨٠,٠٠٠ ج.م',
    '٥٠٠,٠٠٠ ج.م',
    'b',
    'وفق المعادلة المحاسبية: حقوق الملكية = الأصول − الالتزامات = ٥٠٠,٠٠٠ − ١٨٠,٠٠٠ = ٣٢٠,٠٠٠ ج.م.'
  );
  insertQuiz.run(
    c1,
    'عند شراء آلات للمنشأة نقداً، ما هو الطرف المدين في قيد اليومية؟',
    'حساب النقدية',
    'حساب المشتريات',
    'حساب الآلات',
    'حساب رأس المال',
    'c',
    'الآلات أصل ثابت زاد فيُجعل مديناً، بينما النقدية أصل متداول نقص فيُجعل دائناً.'
  );
  insertQuiz.run(
    c1,
    'أي القوائم التالية تُظهر نتيجة أعمال المنشأة من ربح أو خسارة خلال فترة زمنية محددة؟',
    'قائمة المركز المالي',
    'ميزان المراجعة',
    'قائمة الدخل',
    'دفتر الأستاذ العام',
    'c',
    'قائمة الدخل تقابل الإيرادات بالمصروفات لتحديد صافي الربح أو الخسارة خلال الفترة.'
  );

  insertQuiz.run(
    c3,
    'في شركات التضامن، تُعالج فائدة المسحوبات في حساب توزيع الأرباح والخسائر باعتبارها:',
    'مصروفاً يقلل الأرباح القابلة للتوزيع',
    'إيراداً يزيد الأرباح القابلة للتوزيع',
    'أصلاً متداولاً في الميزانية',
    'تخفيضاً لرأس المال',
    'b',
    'فائدة المسحوبات تُعد تعويضاً للشركة وتُضاف إلى صافي الربح في الجانب الدائن لحساب التوزيع.'
  );
  insertQuiz.run(
    c3,
    'عند إصدار أسهم بقيمة أكبر من قيمتها الاسمية، يُدرج الفرق في حساب:',
    'إيرادات تشغيلية',
    'علاوة إصدار أسهم (احتياطي قانوني)',
    'أرباح مرحلة',
    'خسائر رأسمالية',
    'b',
    'علاوة الإصدار تُرحّل للاحتياطي القانوني وفقاً لقانون الشركات المساهمة.'
  );

  insertQuiz.run(
    c4,
    'يُقبل المشروع الاستثماري وفق معيار صافي القيمة الحالية (NPV) عندما يكون:',
    'أقل من الصفر',
    'يساوي الصفر دائماً ولا يقبل ما فوقه',
    'أكبر من أو يساوي الصفر',
    'مساوياً للتكلفة الاستثمارية الأولية',
    'c',
    'NPV ≥ 0 يعني أن المشروع يحقق عائداً يساوي أو يفوق معدل العائد المطلوب.'
  );
  insertQuiz.run(
    c4,
    'تقيس نسبة التداول (Current Ratio) قدرة الشركة على:',
    'سداد التزاماتها قصيرة الأجل من أصولها المتداولة',
    'تعظيم هامش الربح الصافي',
    'سداد القروض طويلة الأجل فقط',
    'زيادة دوران المخزون',
    'a',
    'نسبة التداول = الأصول المتداولة ÷ الالتزامات المتداولة وتقيس السيولة قصيرة الأجل.'
  );

  insertQuiz.run(
    c2,
    'إذا كان معامل مرونة الطلب السعرية لسلعة يساوي 2.5 (بالقيمة المطلقة)، فإن الطلب عليها يُعد:',
    'عديم المرونة',
    'غير مرن',
    'مرناً',
    'متكافئ المرونة',
    'c',
    'عندما تتجاوز القيمة المطلقة للمرونة السعرية الواحد الصحيح يكون الطلب مرناً.'
  );

  // Payments + Demo Receipts + Enrollments
  const insertPayment = db.prepare(`
    INSERT INTO payments (student_id, course_id, method, amount_egp, sender_account, reference_code, receipt_url, notes, status, admin_note, reviewed_by, reviewed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertEnrollment = db.prepare(`
    INSERT OR IGNORE INTO enrollments (student_id, course_id, payment_id)
    VALUES (?, ?, ?)
  `);

  // 1. Approved Vodafone Cash payment -> Ahmed enrolled in ACC-204
  const r1 = ensureDemoReceipt('demo_receipt_vf_approved.svg', {
    method: 'vodafone_cash',
    amount: 220,
    sender: '01023456789',
    receiver: '01099887766',
    reference: 'VFC-8849201',
    dateLabel: '2026-12-01 14:22',
  });
  const p1 = insertPayment.run(
    studentAhmedId,
    c3,
    'vodafone_cash',
    220,
    '01023456789',
    'VFC-8849201',
    r1,
    'تحويل اشتراك مقرر محاسبة الشركات — أحمد طارق',
    'approved',
    'تم التحقق من وصول التحويل وتفعيل المقرر فوراً.',
    adminId,
    '2026-12-01 14:35:00'
  ).lastInsertRowid;
  insertEnrollment.run(studentAhmedId, c3, p1);

  // 2. Approved InstaPay payment -> Ahmed enrolled in ACC-101
  const r2 = ensureDemoReceipt('demo_receipt_ip_approved.svg', {
    method: 'instapay',
    amount: 180,
    sender: 'ahmed.tarek@instapay',
    receiver: 'aql.business@instapay',
    reference: 'IPN-44902188',
    dateLabel: '2026-12-03 19:10',
  });
  const p2 = insertPayment.run(
    studentAhmedId,
    c1,
    'instapay',
    180,
    'ahmed.tarek@instapay',
    'IPN-44902188',
    r2,
    'تحويل إنستا باي لمراجعة مبادئ المحاسبة',
    'approved',
    'تمت المطابقة البنكية عبر إنستا باي.',
    adminId,
    '2026-12-03 19:20:00'
  ).lastInsertRowid;
  insertEnrollment.run(studentAhmedId, c1, p2);

  // 3. Approved InstaPay payment -> Salma enrolled in FIN-301
  const r3 = ensureDemoReceipt('demo_receipt_ip_salma.svg', {
    method: 'instapay',
    amount: 260,
    sender: 'salma.hesham@instapay',
    receiver: 'aql.business@instapay',
    reference: 'IPN-77120455',
    dateLabel: '2026-12-05 11:05',
  });
  const p3 = insertPayment.run(
    studentSalmaId,
    c4,
    'instapay',
    260,
    'salma.hesham@instapay',
    'IPN-77120455',
    r3,
    'اشتراك الإدارة المالية — الفرقة الثالثة',
    'approved',
    'تم التفعيل بنجاح.',
    adminId,
    '2026-12-05 11:18:00'
  ).lastInsertRowid;
  insertEnrollment.run(studentSalmaId, c4, p3);

  // 4. PENDING Vodafone Cash payment (for Admin to review!) -> Omar wants ECO-102
  const r4 = ensureDemoReceipt('demo_receipt_vf_pending.svg', {
    method: 'vodafone_cash',
    amount: 160,
    sender: '01033445566',
    receiver: '01099887766',
    reference: 'VFC-9910432',
    dateLabel: '2026-12-08 21:40',
  });
  insertPayment.run(
    studentOmarId,
    c2,
    'vodafone_cash',
    160,
    '01033445566',
    'VFC-9910432',
    r4,
    'تم التحويل من محفظة والدي — يرجى التفعيل قبل امتحان الميدتيرم',
    'pending',
    '',
    null,
    null
  );

  // 5. PENDING InstaPay payment (for Admin to review!) -> Ahmed wants FIN-301
  const r5 = ensureDemoReceipt('demo_receipt_ip_pending.svg', {
    method: 'instapay',
    amount: 260,
    sender: 'ahmed.tarek@instapay',
    receiver: 'aql.business@instapay',
    reference: 'IPN-90231544',
    dateLabel: '2026-12-09 09:15',
  });
  insertPayment.run(
    studentAhmedId,
    c4,
    'instapay',
    260,
    'ahmed.tarek@instapay',
    'IPN-90231544',
    r5,
    'تحويل فوري عبر إنستا باي لمقرر الإدارة المالية',
    'pending',
    '',
    null,
    null
  );

  // 6. Rejected sample payment -> Salma wrong amount
  const r6 = ensureDemoReceipt('demo_receipt_vf_rejected.svg', {
    method: 'vodafone_cash',
    amount: 210,
    sender: '01065432109',
    receiver: '01099887766',
    reference: 'VFC-5500112',
    dateLabel: '2026-12-04 16:00',
  });
  insertPayment.run(
    studentSalmaId,
    c5,
    'vodafone_cash',
    210,
    '01065432109',
    'VFC-5500112',
    r6,
    'تحويل فودافون كاش',
    'rejected',
    'الرقم المرجعي غير واضح في الإيصال المرفق — يرجى إعادة الرفع بصورة أوضح.',
    adminId,
    '2026-12-04 17:12:00'
  );

  // Seed some progress for Ahmed and Salma
  const insertProgress = db.prepare(`
    INSERT OR IGNORE INTO lesson_progress (student_id, lesson_id) VALUES (?, ?)
  `);
  insertProgress.run(studentAhmedId, c1l1);
  insertProgress.run(studentAhmedId, c3l1);
  insertProgress.run(studentAhmedId, c3l2);
  insertProgress.run(studentSalmaId, c4l1);

  ensureEquivalenceCourses(db);
  ensureProfessionalCourses(db);
  ensureDefaultBundles(db);

  return true;
}

/**
 * Idempotently guarantees the 4 pre-college "معادلة كلية الأعمال" courses (EQ-101..EQ-104)
 * exist even on an already-populated production database, without creating duplicates.
 */
function ensureEquivalenceCourses(db = getDb()) {
  const instructor =
    db.prepare("SELECT id FROM users WHERE role = 'instructor' ORDER BY id ASC LIMIT 1").get() ||
    db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1").get();

  if (!instructor) return 0;

  const findByCode = db.prepare('SELECT id FROM courses WHERE code = ?');
  const insertCourse = db.prepare(`
    INSERT INTO courses (title, code, description, instructor_id, academic_year, department, semester, price_egp, cover_image, is_published)
    VALUES (?, ?, ?, ?, 'معادلة كلية الأعمال', 'معادلة كلية الأعمال', 'الفصل الدراسي الأول', ?, ?, 1)
  `);
  const insertLesson = db.prepare(`
    INSERT INTO lessons (course_id, title, summary, video_url, attachment_label, attachment_url, duration_minutes, order_index, is_free_preview)
    VALUES (?, ?, ?, '', ?, '', ?, ?, ?)
  `);
  const insertQuiz = db.prepare(`
    INSERT INTO quizzes (course_id, question, option_a, option_b, option_c, option_d, correct_option, explanation)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const equivalenceCourses = [
    {
      code: 'EQ-101',
      title: 'اللغة الإنجليزية — معادلة كلية الأعمال',
      description:
        'تأهيل شامل لقواعد اللغة الإنجليزية الأكاديمية والتجارية، الفهم القرائي، الترجمة، وحل نماذج امتحانات معادلة كلية الأعمال خطوة بخطوة.',
      price: 150,
      cover: '/assets/course_marketing_cover.jpg',
      lessons: [
        {
          title: 'تأسيس الأزمنة الأساسية وبناء الجملة الإنجليزية (Tenses & Structure)',
          summary:
            'مراجعة مركزة لأهم الأزمنة المتكررة في امتحانات معادلة كلية الأعمال (المضارع البسيط والمستمر والماضي والتام) مع تطبيقات اختيار من متعدد.',
          attachment: 'ملزمة الأزمنة والقواعد الأساسية — معادلة',
          duration: 42,
          preview: 1,
        },
        {
          title: 'المصطلحات التجارية واستراتيجيات حل قطع الفهم (Business Reading)',
          summary:
            'تدريب عملي على قراءة وفهم القطع الاقتصادية والإدارية واستخراج الإجابات بسرعة ودقة مع أهم مفردات امتحان المعادلة.',
          attachment: 'بنك مفردات وقطع الفهم المحلولة',
          duration: 46,
          preview: 0,
        },
      ],
      quiz: {
        question: 'Choose the correct verb form: The company _____ its annual financial report every December.',
        a: 'publish',
        b: 'publishes',
        c: 'publishing',
        d: 'published yesterday',
        correct: 'b',
        explanation: 'الفاعل مفرد (The company) والجملة تعبر عن عادة دورية (every December) فنستخدم المضارع البسيط باضافة es.',
      },
    },
    {
      code: 'EQ-102',
      title: 'الرياضة البحتة — معادلة كلية الأعمال',
      description:
        'شرح مبسط ومكثف للمحددات والمصفوفات، المتواليات العددية والهندسية، التفاضل والتكامل، والاحتمالات مع مسائل امتحانات المعادلة السابقة.',
      price: 170,
      cover: '/assets/course_finance_cover.jpg',
      lessons: [
        {
          title: 'المحددات والمصفوفات وحل المعادلات الخطية بطريقة كرامر',
          summary:
            'خطوات فك محددات الدرجة الثانية والثالثة، العمليات على المصفوفات، واستخدام قاعدة كرامر في حل نظم المعادلات بسرعة بالآلة الحاسبة.',
          attachment: 'ملزمة المحددات والمصفوفات — أمثلة محلولة',
          duration: 50,
          preview: 1,
        },
        {
          title: 'المتواليات العددية والهندسية وقوانين النهايات والتفاضل',
          summary:
            'استنتاج الحد العام ومجموع المتواليات، وقواعد الاشتقاق الأساسية وتطبيقاتها المباشرة في أسئلة امتحان معادلة كلية الأعمال.',
          attachment: 'شيت قوانين المتواليات والتفاضل',
          duration: 52,
          preview: 0,
        },
      ],
      quiz: {
        question: 'ما قيمة محدد المصفوفة الثنائية [[3, 2], [1, 4]]؟',
        a: '14',
        b: '10',
        c: '5',
        d: '12',
        correct: 'b',
        explanation: 'قيمة المحدد الثنائي = (3 × 4) − (2 × 1) = 12 − 2 = 10.',
      },
    },
    {
      code: 'EQ-103',
      title: 'السلوك التنظيمي — معادلة كلية الأعمال',
      description:
        'دراسة شاملة لمحددات السلوك الإنساني داخل المنظمات، الدافعية، القيادة، فرق العمل، والثقافة التنظيمية بأسلوب تفاعلي مبسط لامتحان المعادلة.',
      price: 150,
      cover: '/assets/course_management_cover.jpg',
      lessons: [
        {
          title: 'مفهوم السلوك التنظيمي وأهميته في إدارة المنظمات الحديثة',
          summary:
            'التعرف على مستويات التحليل (الفرد، الجماعة، المنظمة) والعوامل المؤثرة في الأداء الوظيفي والرضا المهني.',
          attachment: 'ملخص الفصل الأول — السلوك التنظيمي',
          duration: 40,
          preview: 1,
        },
        {
          title: 'نظريات الدافعية (ماسلو وهيرزبرج) وأنماط القيادة الإدارية',
          summary:
            'مقارنة دقيقة بين هرم ماسلو للحاجات ونظرية العاملين لهيرزبرج، والتمييز بين القيادة الديمقراطية والأوتوقراطية والتحويلية.',
          attachment: 'خرائط ذهنية لنظريات الدافعية والقيادة',
          duration: 44,
          preview: 0,
        },
      ],
      quiz: {
        question: 'تُصنَّف الحاجة إلى «الأمان الوظيفي» في هرم ماسلو للحاجات ضمن:',
        a: 'الحاجات الفسيولوجية',
        b: 'حاجات الأمان والاستقرار',
        c: 'حاجات التقدير والاحترام',
        d: 'تحقيق الذات',
        correct: 'b',
        explanation: 'المستوى الثاني في هرم ماسلو بعد الحاجات الفسيولوجية هو حاجات الأمان والاستقرار الوظيفي والمادي.',
      },
    },
    {
      code: 'EQ-104',
      title: 'نظم ومعلومات — معادلة كلية الأعمال',
      description:
        'أساسيات الحاسب الآلي ونظم المعلومات الإدارية، قواعد البيانات، الشبكات والأمن السيبراني، ودور التحول الرقمي في مؤسسات الأعمال.',
      price: 160,
      cover: '/assets/course_accounting_cover.jpg',
      lessons: [
        {
          title: 'الفرق بين البيانات والمعلومات والمعرفة ومكونات نظام المعلومات',
          summary:
            'توضيح دورة معالجة البيانات (المدخلات، المعالجة، المخرجات، التغذية العكسية) وأنواع نظم المعلومات الإدارية TPS و MIS و DSS.',
          attachment: 'ملزمة أساسيات نظم المعلومات — معادلة',
          duration: 42,
          preview: 1,
        },
        {
          title: 'قواعد البيانات والشبكات وأساسيات أمن المعلومات في الأعمال',
          summary:
            'فهم الجداول والمفاتيح الأساسية، أنواع الشبكات (LAN / WAN)، ومبادئ حماية البيانات والتجارة الإلكترونية.',
          attachment: 'بنك أسئلة نظم ومعلومات (MCQ)',
          duration: 46,
          preview: 0,
        },
      ],
      quiz: {
        question: 'البيانات التي تمت معالجتها وتنظيمها لتصبح ذات معنى مفيد لمتخذ القرار تُسمى:',
        a: 'مدخلات خام',
        b: 'معلومات (Information)',
        c: 'أجهزة مادية (Hardware)',
        d: 'بروتوكولات شبكة',
        correct: 'b',
        explanation: 'المعلومات هي ناتج معالجة البيانات الخام وتحويلها إلى صورة منظمة تساعد في اتخاذ القرار.',
      },
    },
  ];

  let added = 0;
  for (const item of equivalenceCourses) {
    if (findByCode.get(item.code)) continue;
    const courseId = insertCourse.run(
      item.title,
      item.code,
      item.description,
      instructor.id,
      item.price,
      item.cover
    ).lastInsertRowid;

    item.lessons.forEach((l, idx) => {
      insertLesson.run(courseId, l.title, l.summary, l.attachment, l.duration, idx + 1, l.preview);
    });

    const q = item.quiz;
    insertQuiz.run(courseId, q.question, q.a, q.b, q.c, q.d, q.correct, q.explanation);
    added += 1;
  }

  return added;
}

/**
 * Idempotently guarantees starter "الشهادات المهنية" courses (PRO-101..PRO-103) exist without duplicates.
 */
function ensureProfessionalCourses(db = getDb()) {
  const instructor =
    db.prepare("SELECT id FROM users WHERE role = 'instructor' ORDER BY id ASC LIMIT 1").get() ||
    db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1").get();

  if (!instructor) return 0;

  const findByCode = db.prepare('SELECT id FROM courses WHERE code = ?');
  const insertCourse = db.prepare(`
    INSERT INTO courses (title, code, description, instructor_id, academic_year, department, semester, price_egp, cover_image, is_published)
    VALUES (?, ?, ?, ?, 'الشهادات المهنية', 'الشهادات المهنية وسوق العمل', 'تأهيل مهني مستمر', ?, ?, 1)
  `);
  const insertLesson = db.prepare(`
    INSERT INTO lessons (course_id, title, summary, video_url, attachment_label, attachment_url, duration_minutes, order_index, is_free_preview)
    VALUES (?, ?, ?, '', ?, '', ?, ?, ?)
  `);
  const insertQuiz = db.prepare(`
    INSERT INTO quizzes (course_id, question, option_a, option_b, option_c, option_d, correct_option, explanation)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const proCourses = [
    {
      code: 'PRO-101',
      title: 'المحاسب المالي المحترف (PFA) وإكسل المحاسبي العملي',
      description:
        'تأهيل عملي لسوق العمل المصري من دفتر اليومية الأمريكي على Excel وحتى إعداد القوائم المالية والضرائب الإلكترونية والفاتورة الإلكترونية.',
      price: 350,
      cover: '/assets/course_accounting_cover.jpg',
      lessons: [
        {
          title: 'تصميم نظام محاسبي كامل على Excel (اليومية الأمريكية وميزان المراجعة)',
          summary:
            'تطبيق عملي لبناء شجرة الحسابات والربط التلقائي بين اليومية الأمريكية وحسابات الأستاذ العام وميزان المراجعة.',
          attachment: 'شيت اليومية الأمريكية الجاهز — PFA',
          duration: 55,
          preview: 1,
        },
        {
          title: 'التطبيق العملي للضريبة على القيمة المضافة والإقرارات الإلكترونية',
          summary:
            'فهم المعالجة المحاسبية لضريبة القيمة المضافة وضريبة الخصم والتحصيل وكيفية تجهيز الإقرار الشهري بدقة.',
          attachment: 'دليل الضرائب الإلكترونية للمحاسب المبتدئ',
          duration: 50,
          preview: 0,
        },
      ],
      quiz: {
        question: 'أي دالة في Excel تُستخدم لتجميع قيم حساب معين بشرط كود الحساب من دفتر اليومية؟',
        a: 'SUMIF / SUMIFS',
        b: 'COUNTBLANK',
        c: 'CONCAT',
        d: 'NOW',
        correct: 'a',
        explanation: 'دالة SUMIF أو SUMIFS تجمع الأرقام المطابقة لشرط محدد مثل كود الحساب أو اسم العميل.',
      },
    },
    {
      code: 'PRO-102',
      title: 'التحليل المالي والنمذجة المالية للشركات (FMVA Track)',
      description:
        'بناء النماذج المالية المتكاملة (3-Statement Financial Model)، تقييم الشركات بالتدفقات النقدية المخصومة (DCF)، وإعداد تقارير الإدارة العليا.',
      price: 420,
      cover: '/assets/course_finance_cover.jpg',
      lessons: [
        {
          title: 'بناء نموذج القوائم المالية الثلاث المترابطة (3-Statement Model)',
          summary:
            'ربط قائمة الدخل والميزانية العمومية وقائمة التدفقات النقدية بديناميكية كاملة وتحليل حساسية الافتراضات.',
          attachment: 'نموذج التحليل المالي التطبيقي — FMVA',
          duration: 60,
          preview: 1,
        },
        {
          title: 'تقييم الشركات باستخدام التدفقات النقدية المخصومة (DCF & WACC)',
          summary:
            'حساب متوسط التكلفة المرجحة لرأس المال WACC وتقدير القيمة النهائية Terminal Value لتحديد القيمة العادلة للسهم.',
          attachment: 'ملخص معادلات التقييم المالي',
          duration: 58,
          preview: 0,
        },
      ],
      quiz: {
        question: 'يُستخدم معدل WACC في نموذج تقييم التدفقات النقدية المخصومة (DCF) بوصفه:',
        a: 'معدل الخصم للتدفقات النقدية الحرة للشركة (FCFF)',
        b: 'نسبة السيولة السريعة',
        c: 'معدل دوران المخزون',
        d: 'معدل الضريبة المقطوعة',
        correct: 'a',
        explanation: 'WACC يمثل متوسط تكلفة التمويل المرجحة ويُستخدم لخصم التدفقات النقدية الحرة للشركة لإيجاد قيمتها الحالية.',
      },
    },
    {
      code: 'PRO-103',
      title: 'المدخل التطبيقي لشهادة المحاسب الإداري المعتمد (CMA — Part 1)',
      description:
        'تأسيس قوي لمحاور شهادة CMA الدولية: التقارير المالية الخارجية، التخطيط والموازنات التقديرية، وإدارة التكاليف والانحرافات بأسئلة محاكاة دولية.',
      price: 480,
      cover: '/assets/course_management_cover.jpg',
      lessons: [
        {
          title: 'الموازنات التقديرية الشاملة (Master Budget) والموازنات المرنة',
          summary:
            'إعداد موازنة المبيعات والإنتاج والنقدية وتحليل الفروق بين الأداء الفعلي والموازنة المرنة.',
          attachment: 'ملخص وحدة الموازنات — CMA Part 1',
          duration: 54,
          preview: 1,
        },
        {
          title: 'تحليل انحرافات التكاليف المعيارية (Standard Costing & Variances)',
          summary:
            'حساب انحرافات السعر والكمية للمواد المباشرة وانحرافات المعدل والكفاءة للأجور المباشرة بأسئلة امتحانات CMA.',
          attachment: 'بنك أسئلة تدريبية — CMA Part 1',
          duration: 56,
          preview: 0,
        },
      ],
      quiz: {
        question: 'تُعد الموازنة المرنة (Flexible Budget) أكثر دقة لتقييم الأداء لأنها:',
        a: 'تعتمد على حجم النشاط الفعلي المحقق بدلاً من الحجم المخطط فقط',
        b: 'تتجاهل التكاليف المتغيرة تماماً',
        c: 'تُعد مرة واحدة كل خمس سنوات',
        d: 'تقتصر على الإيرادات دون المصروفات',
        correct: 'a',
        explanation: 'الموازنة المرنة تُضبط وفق مستوى النشاط الفعلي مما يعزل أثر اختلاف الحجم عن كفاءة التكلفة.',
      },
    },
  ];

  let added = 0;
  for (const item of proCourses) {
    if (findByCode.get(item.code)) continue;
    const courseId = insertCourse.run(
      item.title,
      item.code,
      item.description,
      instructor.id,
      item.price,
      item.cover
    ).lastInsertRowid;

    item.lessons.forEach((l, idx) => {
      insertLesson.run(courseId, l.title, l.summary, l.attachment, l.duration, idx + 1, l.preview);
    });

    const q = item.quiz;
    insertQuiz.run(courseId, q.question, q.a, q.b, q.c, q.d, q.correct, q.explanation);
    added += 1;
  }

  return added;
}

/**
 * Seeds default discounted Course Bundles ONLY if the bundles table is completely empty,
 * so admin deletions/edits are respected and existing data is never duplicated.
 */
function ensureDefaultBundles(db = getDb()) {
  const existingCount = db.prepare('SELECT COUNT(*) AS cnt FROM bundles').get().cnt;
  if (existingCount > 0) return 0;

  const insertBundle = db.prepare(`
    INSERT INTO bundles (title, description, category, price, original_price, is_active)
    VALUES (?, ?, ?, ?, ?, 1)
  `);
  const linkCourse = db.prepare(`
    INSERT OR IGNORE INTO bundle_courses (bundle_id, course_id)
    VALUES (?, ?)
  `);

  let created = 0;

  // 1) باقة معادلة كلية الأعمال الكاملة (4 مواد)
  const eqRows = db
    .prepare("SELECT id, price_egp FROM courses WHERE code IN ('EQ-101', 'EQ-102', 'EQ-103', 'EQ-104') ORDER BY code ASC")
    .all();
  if (eqRows.length > 0) {
    const origPrice = eqRows.reduce((sum, r) => sum + (Number(r.price_egp) || 0), 0) || 630;
    const discPrice = Math.min(origPrice, 450);
    const b1Id = insertBundle.run(
      'باقة معادلة كلية الأعمال الكاملة (4 مواد)',
      'اشترك في مواد المعادلة الأربع معاً (اللغة الإنجليزية + الرياضة البحتة + السلوك التنظيمي + نظم ومعلومات) شاملة المحاضرات وملزمات الـ PDF وبنوك الأسئلة بخصم خاص بإيصال واحد.',
      'معادلة كلية الأعمال',
      discPrice,
      origPrice
    ).lastInsertRowid;
    for (const c of eqRows) linkCourse.run(b1Id, c.id);
    created += 1;
  }

  // 2) باقة التأسيس الجامعي — الفرقة الأولى
  const y1Rows = db
    .prepare("SELECT id, price_egp FROM courses WHERE academic_year = 'الفرقة الأولى' AND is_published = 1 ORDER BY id ASC")
    .all();
  if (y1Rows.length >= 2) {
    const origPrice = y1Rows.reduce((sum, r) => sum + (Number(r.price_egp) || 0), 0);
    const discPrice = Math.max(100, Math.round((origPrice * 0.75) / 10) * 10);
    const b2Id = insertBundle.run(
      `باقة التميز — الفرقة الأولى (${y1Rows.length} مقررات)`,
      'تجميعة مخفّضة لمقررات الفرقة الأولى بكلية التجارة والأعمال شاملة الشرح التأسيسي والمراجعات النهائية والاختبارات.',
      'الفرقة الأولى',
      discPrice,
      origPrice
    ).lastInsertRowid;
    for (const c of y1Rows) linkCourse.run(b2Id, c.id);
    created += 1;
  }

  // 3) باقة الشهادات المهنية وسوق العمل الشاملة
  const proRows = db
    .prepare("SELECT id, price_egp FROM courses WHERE code IN ('PRO-101', 'PRO-102', 'PRO-103') ORDER BY code ASC")
    .all();
  if (proRows.length >= 2) {
    const origPrice = proRows.reduce((sum, r) => sum + (Number(r.price_egp) || 0), 0);
    const discPrice = Math.max(200, Math.round((origPrice * 0.72) / 10) * 10);
    const b3Id = insertBundle.run(
      'باقة التأهيل المهني وسوق العمل الشاملة (PFA + FMVA + CMA)',
      'مسار احترافي متكامل يجمع المحاسبة العملية على Excel والتحليل المالي وتأسيس شهادة CMA الدولية بتوفير كبير.',
      'الشهادات المهنية',
      discPrice,
      origPrice
    ).lastInsertRowid;
    for (const c of proRows) linkCourse.run(b3Id, c.id);
    created += 1;
  }

  return created;
}

function ensureDefaultSettings(db) {
  const defaults = [
    ['vodafone_cash_number', '01099887766'],
    ['vodafone_cash_name', 'منصة عقل التعليمية — كلية الأعمال'],
    ['instapay_ipa', 'aql.business@instapay'],
    ['instapay_name', 'Aql Educational Platform — كلية الأعمال'],
    ['support_whatsapp', '01099887766'],
    ['platform_announcement', 'أهلاً بك في منصة عقل لكلية الأعمال — التفعيل عبر فودافون كاش وإنستا باي أو أكواد التفعيل الفورية.'],
    ['max_student_devices', '1'],
    ['watermark_enabled', 'true'],
    ['notify_telegram_enabled', 'false'],
    ['telegram_bot_token', ''],
    ['telegram_chat_id', ''],
    ['notify_whatsapp_enabled', 'false'],
    ['whatsapp_provider', 'meta_cloud'],
    ['whatsapp_phone_number_id', ''],
    ['whatsapp_api_url', ''],
    ['whatsapp_access_token', ''],
    ['whatsapp_admin_phone', ''],
    ['notify_sms_enabled', 'false'],
    ['sms_provider', 'twilio'],
    ['sms_account_sid', ''],
    ['sms_auth_token', ''],
    ['sms_sender_id', 'AqlPlatform'],
    ['sms_custom_url', ''],
    ['sms_admin_phone', ''],
  ];

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)
  `);
  for (const [k, v] of defaults) {
    stmt.run(k, v);
  }
}

if (require.main === module) {
  const seeded = seedIfEmpty(false);
  console.log(seeded ? 'Aql Platform database seeded successfully.' : 'Database already contains data (equivalence, professional & bundles verified).');
}

module.exports = { seedIfEmpty, ensureEquivalenceCourses, ensureProfessionalCourses, ensureDefaultBundles };
