export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatEGP(amount) {
  const n = Number(amount) || 0;
  return `${n.toLocaleString('ar-EG')} ج.م`;
}

export function formatDate(isoString) {
  if (!isoString) return '—';
  const normalized = isoString.includes('T') ? isoString : `${isoString.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return isoString;
  return new Intl.DateTimeFormat('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function roleLabel(role) {
  if (role === 'admin') return 'مدير النظام (أدمن)';
  if (role === 'instructor') return 'محاضر جامعي';
  return 'طالب كلية الأعمال';
}

export function roleBadgeHtml(role) {
  if (role === 'admin') return '<span class="badge badge--gold">أدمن</span>';
  if (role === 'instructor') return '<span class="badge badge--emerald">محاضر</span>';
  return '<span class="badge badge--neutral">طالب</span>';
}

export function paymentMethodBadge(method) {
  if (method === 'vodafone_cash') {
    return '<span class="pay-badge pay-badge--vf">فودافون كاش</span>';
  }
  return '<span class="pay-badge pay-badge--ip">إنستا باي</span>';
}

export function paymentStatusBadge(status) {
  if (status === 'approved') return '<span class="badge badge--success">مقبول ومُفعّل</span>';
  if (status === 'rejected') return '<span class="badge badge--danger">مرفوض</span>';
  return '<span class="badge badge--warn">قيد المراجعة</span>';
}

export function showToast(message, type = 'default') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type === 'success' ? 'toast--success' : type === 'error' ? 'toast--error' : ''}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = 'opacity 200ms ease, transform 200ms ease';
    setTimeout(() => el.remove(), 220);
  }, 3600);
}

export function openModal({ title, contentHtml, large = false, onMount }) {
  const root = document.getElementById('modal-root');
  if (!root) return;

  root.innerHTML = `
    <div class="modal-dialog ${large ? 'modal-dialog--lg' : ''}">
      <div class="modal-header">
        <h3>${esc(title)}</h3>
        <button type="button" class="modal-close" id="modal-close-btn" aria-label="إغلاق">×</button>
      </div>
      <div class="modal-body" id="modal-body-slot">${contentHtml}</div>
    </div>
  `;
  root.hidden = false;
  document.body.style.overflow = 'hidden';

  const close = () => closeModal();
  root.querySelector('#modal-close-btn')?.addEventListener('click', close);
  root.onclick = (e) => {
    if (e.target === root) close();
  };

  if (typeof onMount === 'function') {
    onMount(root.querySelector('#modal-body-slot'), close);
  }
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.hidden = true;
  root.innerHTML = '';
  document.body.style.overflow = '';
}

export function openReceiptLightbox(receiptUrl, metaTitle = 'معاينة إيصال التحويل') {
  openModal({
    title: metaTitle,
    contentHtml: `
      <div style="text-align:center;">
        <img src="${esc(receiptUrl)}" alt="إيصال التحويل" style="max-height:68vh;margin:0 auto;border-radius:12px;border:1px solid var(--border-subtle);" />
        <div style="margin-top:16px;display:flex;justify-content:center;gap:10px;">
          <a href="${esc(receiptUrl)}" target="_blank" rel="noopener" class="btn btn--secondary btn--sm">فتح الإيصال في نافذة مستقلة</a>
        </div>
      </div>
    `,
  });
}

export async function copyToClipboard(text, label = 'تم النسخ') {
  const preview = text.includes('\n') || text.length > 36 ? label : `${label}: ${text}`;
  try {
    await navigator.clipboard.writeText(text);
    showToast(preview, 'success');
  } catch {
    const temp = document.createElement('textarea');
    temp.value = text;
    document.body.appendChild(temp);
    temp.select();
    document.execCommand('copy');
    temp.remove();
    showToast(preview, 'success');
  }
}

export function renderLoading(text = 'جاري تحميل البيانات...') {
  return `
    <div class="loading-box">
      <div class="spinner"></div>
      <span>${esc(text)}</span>
    </div>
  `;
}
