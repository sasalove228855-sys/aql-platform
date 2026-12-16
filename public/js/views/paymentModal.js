import { apiRequest, fileToDataUrl } from '../api.js?v=3';
import { state } from '../state.js?v=3';
import { esc, formatEGP, openModal, showToast, copyToClipboard } from '../ui.js?v=3';

/**
 * Opens unified checkout modal for either a single Course or a multi-course Bundle.
 * Supports Vodafone Cash, InstaPay, and Instant Activation Code redemption.
 */
export function openPaymentCheckoutModal(item, onSubmitted, initialMethod = 'vodafone_cash') {
  if (!state.user) {
    showToast('يرجى تسجيل الدخول بحساب طالب أولاً للاشتراك', 'error');
    window.location.hash = '#/auth';
    return;
  }

  const isBundle = Boolean(item.isBundle || Array.isArray(item.courses));
  const priceEgp = isBundle ? Number(item.price) || 0 : Number(item.price_egp) || 0;
  const origPriceEgp = isBundle ? Number(item.original_price) || priceEgp : priceEgp;

  let selectedMethod = initialMethod || 'vodafone_cash';
  let receiptDataUrl = '';
  const settings = state.settings || {};

  const renderTransferDetails = () => {
    if (selectedMethod === 'activation_code') {
      return `
        <div class="transfer-box" style="background:var(--brand-emerald-soft);border-color:var(--brand-emerald-border);">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <strong style="color:var(--brand-emerald);">التفعيل الفوري بكود الاشتراك</strong>
            <span class="badge badge--emerald">تفعيل لحظي بدون انتظار</span>
          </div>
          <p style="font-size:0.86rem;color:var(--ink-secondary);">
            أدخل كود التفعيل المطبوع على الكارت أو المستلم من السنتر/الدعم الفني ليتم فتح ${
              isBundle ? 'جميع مقررات الباقة' : 'المقرر'
            } في حسابك فوراً في نفس اللحظة.
          </p>
        </div>
      `;
    }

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
            <li>حوّل مبلغ <strong>${formatEGP(priceEgp)}</strong> إلى الرقم الموضح أعلاه.</li>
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
          <li>أدخل العنوان <span class="mono">${esc(ipa)}</span> وحوّل مبلغ <strong>${formatEGP(priceEgp)}</strong>.</li>
          <li>احتفظ بصورة إيصال العملية (Screenshot) وارفعها أدناه مع الرقم المرجعي للتحويل.</li>
        </ol>
      </div>
    `;
  };

  openModal({
    title: `${isBundle ? 'الاشتراك في باقة مخفّضة' : 'الاشتراك في المقرر'} — ${item.title}`,
    large: true,
    contentHtml: `
      <div style="padding:14px 16px;border-radius:12px;background:var(--brand-emerald-soft);border:1px solid var(--brand-emerald-border);margin-bottom:18px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
              ${isBundle ? '<span class="badge badge--gold">باقة مجمّعة مخفّضة</span>' : ''}
              <strong style="font-family:var(--font-display);font-size:1.02rem;">${esc(item.title)}</strong>
            </div>
            <small style="color:var(--ink-secondary);">
              ${
                isBundle
                  ? `${esc(item.category || 'منصة عقل')} • تشمل ${(item.courses || []).length} مقررات كاملة`
                  : `${esc(item.academic_year)} • ${esc(item.department)}`
              }
            </small>
          </div>
          <div style="text-align:left;">
            ${
              isBundle && origPriceEgp > priceEgp
                ? `<div class="price-old num">${formatEGP(origPriceEgp)}</div>`
                : ''
            }
            <div class="course-price num" style="color:var(--brand-emerald);">${formatEGP(priceEgp)}</div>
          </div>
        </div>
        ${
          isBundle && Array.isArray(item.courses) && item.courses.length
            ? `
              <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--brand-emerald-border);display:flex;flex-wrap:wrap;gap:6px;">
                ${item.courses
                  .map(
                    (c) =>
                      `<span class="badge badge--neutral" style="background:#fff;">✓ ${esc(c.title)}</span>`
                  )
                  .join('')}
              </div>
            `
            : ''
        }
      </div>

      <div style="margin-bottom:8px;font-family:var(--font-display);font-weight:700;font-size:0.92rem;">١. اختر وسيلة الدفع أو التفعيل</div>
      <div class="payment-methods-grid payment-methods-grid--3">
        <button type="button" class="pay-method-card is-vf ${selectedMethod === 'vodafone_cash' ? 'is-selected' : ''}" id="select-vf-btn">
          <strong style="color:var(--vf-red);">فودافون كاش</strong>
          <small>تحويل من أي محفظة إلكترونية</small>
        </button>
        <button type="button" class="pay-method-card is-ip ${selectedMethod === 'instapay' ? 'is-selected' : ''}" id="select-ip-btn">
          <strong style="color:var(--ip-blue);">إنستا باي — InstaPay</strong>
          <small>تحويل بنكي لحظي ٢٤/٧</small>
        </button>
        <button type="button" class="pay-method-card is-code ${selectedMethod === 'activation_code' ? 'is-selected' : ''}" id="select-code-btn">
          <strong style="color:var(--brand-emerald);">تفعيل بكود سريع</strong>
          <small>تفعيل فوري بكود AQL-XXXX</small>
        </button>
      </div>

      <div id="transfer-details-slot">${renderTransferDetails()}</div>

      <form id="code-redeem-modal-form" class="form-grid" ${selectedMethod === 'activation_code' ? '' : 'hidden'}>
        <div class="field">
          <label for="modal-activation-code">أدخل كود التفعيل السريع</label>
          <input
            class="input code-input"
            style="max-width:none;font-size:1.08rem;padding:12px;"
            id="modal-activation-code"
            name="code"
            placeholder="AQL-XXXX-XXXX"
            autocomplete="off"
            required
          />
        </div>
        <div style="display:flex;align-items:center;justify-content:flex-end;gap:10px;margin-top:6px;">
          <button type="button" class="btn btn--secondary" data-close-modal="1">إلغاء</button>
          <button type="submit" class="btn btn--primary" id="submit-code-modal-btn">تفعيل الكود فوراً</button>
        </div>
      </form>

      <form id="payment-submit-form" class="form-grid" ${selectedMethod === 'activation_code' ? 'hidden' : ''}>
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
          <button type="button" class="btn btn--secondary" data-close-modal="1">إلغاء</button>
          <button type="submit" class="btn btn--primary" id="submit-pay-btn">تأكيد وإرسال إيصال الدفع</button>
        </div>
      </form>
    `,
    onMount(body, close) {
      const vfBtn = body.querySelector('#select-vf-btn');
      const ipBtn = body.querySelector('#select-ip-btn');
      const codeBtn = body.querySelector('#select-code-btn');
      const detailsSlot = body.querySelector('#transfer-details-slot');
      const senderLabel = body.querySelector('#pay-sender-label');
      const senderInput = body.querySelector('#pay-sender');
      const fileInput = body.querySelector('#pay-receipt-file');
      const previewImg = body.querySelector('#receipt-preview-img');
      const placeholder = body.querySelector('#receipt-upload-placeholder');
      const payForm = body.querySelector('#payment-submit-form');
      const codeForm = body.querySelector('#code-redeem-modal-form');
      const submitBtn = body.querySelector('#submit-pay-btn');
      const submitCodeBtn = body.querySelector('#submit-code-modal-btn');

      const bindCopy = () => {
        body.querySelector('#copy-account-btn')?.addEventListener('click', () => {
          const val = body.querySelector('#copy-target-val')?.textContent?.trim() || '';
          copyToClipboard(
            val,
            selectedMethod === 'vodafone_cash' ? 'تم نسخ رقم فودافون كاش' : 'تم نسخ عنوان إنستا باي'
          );
        });
      };
      bindCopy();

      const switchMethod = (method) => {
        selectedMethod = method;
        vfBtn.classList.toggle('is-selected', method === 'vodafone_cash');
        ipBtn.classList.toggle('is-selected', method === 'instapay');
        codeBtn.classList.toggle('is-selected', method === 'activation_code');
        detailsSlot.innerHTML = renderTransferDetails();
        bindCopy();

        const isCode = method === 'activation_code';
        payForm.hidden = isCode;
        codeForm.hidden = !isCode;

        if (!isCode) {
          if (method === 'vodafone_cash') {
            senderLabel.textContent = 'رقم المحفظة المحوّل منها';
            senderInput.placeholder = '010XXXXXXXX';
          } else {
            senderLabel.textContent = 'عنوان إنستا باي (IPA) أو رقم الهاتف المحوّل منه';
            senderInput.placeholder = 'username@instapay';
          }
        } else {
          body.querySelector('#modal-activation-code')?.focus();
        }
      };

      vfBtn.addEventListener('click', () => switchMethod('vodafone_cash'));
      ipBtn.addEventListener('click', () => switchMethod('instapay'));
      codeBtn.addEventListener('click', () => switchMethod('activation_code'));
      body.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', close));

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

      codeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const codeVal = body.querySelector('#modal-activation-code')?.value?.trim() || '';
        if (!codeVal) return;

        submitCodeBtn.disabled = true;
        submitCodeBtn.textContent = 'جاري التحقق والتفعيل...';
        try {
          const res = await apiRequest('/api/payments/redeem-code', {
            method: 'POST',
            body: { code: codeVal },
          });
          showToast(res.message, 'success');
          close();
          if (typeof onSubmitted === 'function') onSubmitted({ redeemed: true, ...res });
        } catch (err) {
          showToast(err.message, 'error');
          submitCodeBtn.disabled = false;
          submitCodeBtn.textContent = 'تفعيل الكود فوراً';
        }
      });

      payForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!receiptDataUrl) {
          showToast('يرجى إرفاق صورة إيصال التحويل قبل الإرسال', 'error');
          return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'جاري رفع الإيصال...';
        try {
          const fd = new FormData(payForm);
          const payload = {
            method: selectedMethod,
            sender_account: fd.get('sender_account'),
            reference_code: fd.get('reference_code'),
            notes: fd.get('notes'),
            receipt_data_url: receiptDataUrl,
          };
          if (isBundle) {
            payload.bundle_id = item.id;
          } else {
            payload.course_id = item.id;
          }

          const res = await apiRequest('/api/payments', {
            method: 'POST',
            body: payload,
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
