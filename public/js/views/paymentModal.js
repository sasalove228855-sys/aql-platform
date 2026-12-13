import { apiRequest, fileToDataUrl } from '../api.js?v=2';
import { state } from '../state.js?v=2';
import { esc, formatEGP, openModal, showToast, copyToClipboard } from '../ui.js?v=2';

export function openPaymentCheckoutModal(course, onSubmitted) {
  if (!state.user) {
    showToast('يرجى تسجيل الدخول بحساب طالب أولاً للاشتراك في المقرر', 'error');
    window.location.hash = '#/auth';
    return;
  }

  let selectedMethod = 'vodafone_cash';
  let receiptDataUrl = '';
  const settings = state.settings || {};

  const renderTransferDetails = () => {
    if (selectedMethod === 'vodafone_cash') {
      const wallet = settings.vodafone_cash_number || '01099887766';
      const holder = settings.vodafone_cash_name || 'منصة عقل التعليمية';
      return `
        <div class="transfer-box">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <strong>بيانات التحويل عبر فودافون كاش</strong>
            <span class="pay-badge pay-badge--vf">Vodafone Cash</span>
          </div>
          <div class="transfer-account-row">
            <div>
              <div class="field-hint">رقم محفظة منصة عقل</div>
              <div class="transfer-account-value" id="copy-target-val">${esc(wallet)}</div>
              <div class="field-hint">${esc(holder)}</div>
            </div>
            <button type="button" class="btn btn--secondary btn--sm" id="copy-account-btn">نسخ الرقم</button>
          </div>
          <ol class="transfer-steps">
            <li>اطلب كود <span class="mono">#9*</span> أو افتح تطبيق <strong>أنا فودافون</strong> واختر «تحويل أموال».</li>
            <li>حوّل مبلغ <strong>${formatEGP(course.price_egp)}</strong> إلى الرقم الموضح أعلاه.</li>
            <li>التقط صورة (Screenshot) لرسالة تأكيد التحويل وأرفقها أدناه مع الرقم المرجعي.</li>
          </ol>
        </div>
      `;
    }

    const ipa = settings.instapay_ipa || 'aql.business@instapay';
    const holder = settings.instapay_name || 'Aql Educational Platform';
    return `
      <div class="transfer-box">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <strong>بيانات التحويل اللحظي عبر إنستا باي</strong>
          <span class="pay-badge pay-badge--ip">InstaPay</span>
        </div>
        <div class="transfer-account-row">
          <div>
            <div class="field-hint">عنوان الدفع اللحظي (IPA)</div>
            <div class="transfer-account-value" id="copy-target-val">${esc(ipa)}</div>
            <div class="field-hint">${esc(holder)}</div>
          </div>
          <button type="button" class="btn btn--secondary btn--sm" id="copy-account-btn">نسخ العنوان</button>
        </div>
        <ol class="transfer-steps">
          <li>افتح تطبيق <strong>InstaPay</strong> واختر «إرسال نقود» إلى عنوان دفع لحظي (IPA).</li>
          <li>أدخل العنوان <span class="mono">${esc(ipa)}</span> وحوّل مبلغ <strong>${formatEGP(course.price_egp)}</strong>.</li>
          <li>احتفظ بصورة إيصال العملية (Screenshot) وارفعها أدناه مع الرقم المرجعي للتحويل.</li>
        </ol>
      </div>
    `;
  };

  openModal({
    title: `الاشتراك في المقرر — ${course.title}`,
    large: true,
    contentHtml: `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-radius:10px;background:var(--brand-emerald-soft);border:1px solid var(--brand-emerald-border);margin-bottom:18px;flex-wrap:wrap;">
        <div>
          <strong style="display:block;font-family:var(--font-display);">${esc(course.title)}</strong>
          <small style="color:var(--ink-secondary);">${esc(course.academic_year)} • ${esc(course.department)}</small>
        </div>
        <div class="course-price" style="color:var(--brand-emerald);">${formatEGP(course.price_egp)}</div>
      </div>

      <div style="margin-bottom:8px;font-family:var(--font-display);font-weight:700;font-size:0.92rem;">١. اختر وسيلة الدفع المناسبة لك</div>
      <div class="payment-methods-grid">
        <button type="button" class="pay-method-card is-vf is-selected" id="select-vf-btn">
          <strong style="color:var(--vf-red);">فودافون كاش</strong>
          <small>التحويل من أي محفظة إلكترونية في مصر</small>
        </button>
        <button type="button" class="pay-method-card is-ip" id="select-ip-btn">
          <strong style="color:var(--ip-blue);">إنستا باي — InstaPay</strong>
          <small>تحويل بنكي لحظي مجاني على مدار الساعة</small>
        </button>
      </div>

      <div id="transfer-details-slot">${renderTransferDetails()}</div>

      <form id="payment-submit-form" class="form-grid">
        <div class="form-grid form-grid--2">
          <div class="field">
            <label for="pay-sender" id="pay-sender-label">رقم المحفظة المحوّل منها</label>
            <input class="input mono" id="pay-sender" name="sender_account" required placeholder="010XXXXXXXX" value="${esc(state.user.phone || '')}" />
          </div>
          <div class="field">
            <label for="pay-ref">الرقم المرجعي للعملية (Transaction ID)</label>
            <input class="input mono" id="pay-ref" name="reference_code" required placeholder="مثال: VFC-982341 أو IPN-445210" />
          </div>
        </div>

        <div class="field">
          <label for="pay-receipt-file">٢. ارفع صورة إيصال التحويل (Screenshot)</label>
          <label class="receipt-upload-zone" for="pay-receipt-file">
            <input type="file" id="pay-receipt-file" accept="image/png,image/jpeg,image/webp" hidden />
            <div id="receipt-upload-placeholder">
              <strong style="display:block;font-family:var(--font-display);margin-bottom:4px;">اضغط لاختيار صورة الإيصال من جهازك</strong>
              <span class="field-hint">يدعم PNG و JPG و WebP بحد أقصى ٥ ميجابايت</span>
            </div>
            <img id="receipt-preview-img" class="receipt-preview" alt="معاينة الإيصال" hidden />
          </label>
        </div>

        <div class="field">
          <label for="pay-notes">ملاحظات إضافية (اختياري)</label>
          <input class="input" id="pay-notes" name="notes" placeholder="مثال: التحويل تم من محفظة ولي الأمر" />
        </div>

        <div style="display:flex;align-items:center;justify-content:flex-end;gap:10px;margin-top:6px;">
          <button type="button" class="btn btn--secondary" id="cancel-pay-btn">إلغاء</button>
          <button type="submit" class="btn btn--primary" id="submit-pay-btn">تأكيد وإرسال إيصال الدفع</button>
        </div>
      </form>
    `,
    onMount(body, close) {
      const vfBtn = body.querySelector('#select-vf-btn');
      const ipBtn = body.querySelector('#select-ip-btn');
      const detailsSlot = body.querySelector('#transfer-details-slot');
      const senderLabel = body.querySelector('#pay-sender-label');
      const senderInput = body.querySelector('#pay-sender');
      const fileInput = body.querySelector('#pay-receipt-file');
      const previewImg = body.querySelector('#receipt-preview-img');
      const placeholder = body.querySelector('#receipt-upload-placeholder');
      const form = body.querySelector('#payment-submit-form');
      const submitBtn = body.querySelector('#submit-pay-btn');

      const bindCopy = () => {
        body.querySelector('#copy-account-btn')?.addEventListener('click', () => {
          const val = body.querySelector('#copy-target-val')?.textContent?.trim() || '';
          copyToClipboard(val, selectedMethod === 'vodafone_cash' ? 'تم نسخ رقم فودافون كاش' : 'تم نسخ عنوان إنستا باي');
        });
      };
      bindCopy();

      const switchMethod = (method) => {
        selectedMethod = method;
        vfBtn.classList.toggle('is-selected', method === 'vodafone_cash');
        ipBtn.classList.toggle('is-selected', method === 'instapay');
        detailsSlot.innerHTML = renderTransferDetails();
        bindCopy();
        if (method === 'vodafone_cash') {
          senderLabel.textContent = 'رقم المحفظة المحوّل منها';
          senderInput.placeholder = '010XXXXXXXX';
        } else {
          senderLabel.textContent = 'عنوان إنستا باي (IPA) أو رقم الهاتف المحوّل منه';
          senderInput.placeholder = 'username@instapay';
        }
      };

      vfBtn.addEventListener('click', () => switchMethod('vodafone_cash'));
      ipBtn.addEventListener('click', () => switchMethod('instapay'));
      body.querySelector('#cancel-pay-btn')?.addEventListener('click', close);

      fileInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) {
          showToast('حجم الصورة يجب ألا يتجاوز ٥ ميجابايت', 'error');
          return;
        }
        try {
          receiptDataUrl = await fileToDataUrl(file);
          previewImg.src = receiptDataUrl;
          previewImg.hidden = false;
          placeholder.innerHTML = `<span class="badge badge--success">تم اختيار الإيصال: ${esc(file.name)}</span>`;
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!receiptDataUrl) {
          showToast('يرجى إرفاق صورة إيصال التحويل قبل الإرسال', 'error');
          return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'جاري رفع الإيصال...';
        try {
          const fd = new FormData(form);
          const res = await apiRequest('/api/payments', {
            method: 'POST',
            body: {
              course_id: course.id,
              method: selectedMethod,
              sender_account: fd.get('sender_account'),
              reference_code: fd.get('reference_code'),
              notes: fd.get('notes'),
              receipt_data_url: receiptDataUrl,
            },
          });
          showToast(res.message, 'success');
          close();
          if (typeof onSubmitted === 'function') onSubmitted(res.payment);
        } catch (err) {
          showToast(err.message, 'error');
          submitBtn.disabled = false;
          submitBtn.textContent = 'تأكيد وإرسال إيصال الدفع';
        }
      });
    },
  });
}
