/* UI only: existing canonical joint POST forms remain the write authority. */
(() => {
    'use strict';
    const root = document.querySelector('[data-joint-journal]');
    if (!root) return;
    const dialog = root.querySelector('[data-joint-lesson-dialog]');
    const opener = root.querySelector('[data-joint-open-lesson]');
    if (dialog && opener) {
        opener.addEventListener('click', () => dialog.showModal());
        root.querySelectorAll('[data-joint-close-lesson]').forEach(button => {
            button.addEventListener('click', () => dialog.close());
        });
        dialog.addEventListener('close', () => opener.focus());
    }
    root.querySelectorAll('[data-joint-cell]').forEach(cell => {
        const attendance = cell.querySelector('[data-joint-attendance]');
        const score = cell.querySelector('[data-joint-score]');
        if (!attendance || !score) return;
        const sync = () => { score.disabled = attendance.value === 'absent'; };
        attendance.addEventListener('change', sync);
        score.addEventListener('input', () => {
            if (score.value !== '' && attendance.value !== 'present') {
                attendance.value = 'present';
                attendance.dispatchEvent(new Event('change', {bubbles: true}));
            }
        });
        sync();
    });

    /* Sahib 2026-12-18: «15 dəq. olar-olmaz bloklansın — UI-da da dəyişə bilməsin». Xananın son anı (server —
       journal_cell_locks.grid_cell `lock_at`) çatanda (3 san. erkən) xana bazadakı dəyərə qayıdır və bağlanır;
       bağlı sahə formada göndərilmir — server rəddi və «dəyişmişəm» təəssüratı olmur. Saat serverdəndir.
       QA 2026-12-26: müəllimin yazıb hələ yadda saxlamadığı qeyd istisnadır — xana yenə bağlanır, amma dəyər görünür
       və formada qalır: server onu yazır, ya da səbəbi ilə «Yazılmamış qeydlər»də saxlayır (əvvəl səssiz itirdi). */
    const form = root.querySelector('[data-joint-marks-form]');
    if (!form) return;
    const EARLY_MS = 3000;
    const base = Number(form.getAttribute('data-joint-now')) * 1000;
    // Saat cavabın gəldiyi ana bağlanır (ağır səhifədə skript gec icra olunsa da gecikmir) — journal_cell_lock_timer.js kimi.
    let anchor = Date.now();
    try {
        const nav = window.performance && window.performance.getEntriesByType
            ? window.performance.getEntriesByType('navigation')[0] : null;
        if (nav && nav.responseStart > 0 && window.performance.timeOrigin) {
            anchor = Math.min(anchor, window.performance.timeOrigin + nav.responseStart);
        }
    } catch (err) { /* köhnə brauzer */ }
    const offset = base ? base + 999 - anchor : 0;
    const now = () => Date.now() + offset;
    const due = (editor) => {
        const at = Date.parse(editor.getAttribute('data-joint-lock-at') || '');
        return !!at && at - EARLY_MS <= now();
    };
    const text = (status, score) => status === 'absent' ? 'q/b' : status === 'present' ? (score ? 'i/e · ' + score : 'i/e') : '—';
    /* Xanada bazadakından fərqli, yadda saxlanmamış dəyər; yoxdursa «». */
    const unsaved = (bits, attendance, score) => {
        const status = attendance ? attendance.value : '';
        const typed = score && status !== 'absent' ? score.value.trim() : '';
        const before = bits[0] === 'present' ? bits[1] || '' : '';
        const sameScore = !score || (typed === '' || before === '' ? typed === before : Number(typed) === Number(before));
        return status === '' || (status === bits[0] && sameScore) ? '' : text(status, typed);
    };
    const lockEditor = (editor) => {
        const td = editor.closest('td');
        const orig = td && td.querySelector('input[name^="orig__"]');
        const bits = (orig ? orig.value : '').split('|');
        const attendance = editor.querySelector('[data-joint-attendance]');
        const score = editor.querySelector('[data-joint-score]');
        const label = text(bits[0], bits[1]);
        const pending = unsaved(bits, attendance, score);
        // Düzgün olmayan bal (məs. 11) göndərilmir: gizli xanada düzəltmək olmur, bütün göndərişi dayandırardı — yalnız görünür.
        const keep = pending && (!score || score.disabled || score.validity.valid);
        if (!keep) [attendance, score].forEach(field => { if (field) field.disabled = true; });
        editor.removeAttribute('data-joint-lock-at');
        editor.hidden = true;
        const span = document.createElement('span');
        span.className = 'joint-locked-mark';
        span.title = form.getAttribute('data-joint-lock-title') || '';
        span.textContent = label;
        const icon = document.createElement('i');
        icon.className = 'fas fa-lock';
        icon.setAttribute('aria-hidden', 'true');
        span.appendChild(icon);
        if (pending) {
            const note = document.createElement('span');
            note.className = 'joint-unsaved-mark';
            note.setAttribute('role', 'status');
            note.textContent = (form.getAttribute('data-joint-unsaved') || '') + ' ' + pending;
            span.appendChild(note);
        }
        editor.parentNode.insertBefore(span, editor.nextSibling);
    };
    let timer = 0;
    const tick = () => {
        window.clearTimeout(timer);
        let next = Infinity;
        form.querySelectorAll('[data-joint-lock-at]').forEach(editor => {
            if (due(editor)) lockEditor(editor);
            else next = Math.min(next, Date.parse(editor.getAttribute('data-joint-lock-at')) - EARLY_MS - now());
        });
        if (next !== Infinity) timer = window.setTimeout(tick, Math.max(250, Math.min(next + 50, 5000)));
    };
    ['mousedown', 'touchstart', 'focusin'].forEach(type => {
        form.addEventListener(type, event => {
            const editor = event.target.closest && event.target.closest('[data-joint-lock-at]');
            if (!editor || !due(editor)) return;
            lockEditor(editor);
            if (type !== 'focusin') event.preventDefault();
        }, true);
    });
    form.addEventListener('submit', tick, true); // göndərişdən dərhal əvvəl vaxtı çatanlar bağlanır (göndərilmir)
    tick();
})();
