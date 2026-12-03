/* ════════════════════════════════════════════════════════════════════════════
   EMSArena — Kurs forması (reusable enhancer)
   Cover dropzone önizləmə + sil, başlıq sayğacı.
   Idempotent: həm tam səhifədə (DOMContentLoaded), həm də AJAX modalında
   (modal JS `EMSCourseForm.init(scope)` çağırır) işləyir.
   ════════════════════════════════════════════════════════════════════════════ */
(function (window, document) {
  "use strict";

  function initCover(form) {
    var dropzone = form.querySelector("[data-ems-cover]");
    if (!dropzone) return;

    var input = dropzone.querySelector('input[type="file"]');
    var preview = form.querySelector("[data-ems-preview]");
    var previewImg = preview && preview.querySelector("[data-ems-preview-img]");
    var removeBtn = preview && preview.querySelector("[data-ems-preview-remove]");
    if (!input || !preview || !previewImg) return;

    function showPreview(file) {
      var reader = new FileReader();
      reader.onload = function (e) {
        previewImg.src = e.target.result;
        preview.classList.add("show");
        dropzone.style.display = "none";
      };
      reader.readAsDataURL(file);
    }

    function clearPreview() {
      input.value = "";
      previewImg.src = "";
      preview.classList.remove("show");
      dropzone.style.display = "";
    }

    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (file && /^image\//.test(file.type)) {
        showPreview(file);
      } else {
        clearPreview();
      }
    });

    if (removeBtn) {
      removeBtn.addEventListener("click", function (e) {
        e.preventDefault();
        clearPreview();
      });
    }

    // drag-over vizual geri-bildiriş (fayl seçimi native <input> üzərindən)
    ["dragenter", "dragover"].forEach(function (ev) {
      dropzone.addEventListener(ev, function (e) {
        e.preventDefault();
        dropzone.classList.add("dragover");
      });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      dropzone.addEventListener(ev, function () {
        dropzone.classList.remove("dragover");
      });
    });
  }

  function initCounter(form) {
    var counters = form.querySelectorAll("[data-ems-counter-for]");
    Array.prototype.forEach.call(counters, function (counter) {
      var fieldId = counter.getAttribute("data-ems-counter-for");
      var max = parseInt(counter.getAttribute("data-ems-counter-max"), 10) || 0;
      var field = form.querySelector("#" + (window.CSS && CSS.escape ? CSS.escape(fieldId) : fieldId));
      if (!field) return;

      function update() {
        var len = (field.value || "").length;
        counter.textContent = max ? len + "/" + max : String(len);
      }
      field.addEventListener("input", update);
      update();
    });
  }

  var EMSCourseForm = {
    /**
     * Verilmiş scope (document/element) daxilindəki bütün kurs formalarını
     * gücləndirir. Təkrar çağırışa qarşı qorunur (data flag).
     */
    init: function (scope) {
      scope = scope || document;
      var forms = scope.querySelectorAll
        ? scope.querySelectorAll("[data-ems-course-form]")
        : [];
      // scope özü forma ola bilər (modal body daxilində)
      if (scope.matches && scope.matches("[data-ems-course-form]")) {
        enhance(scope);
      }
      Array.prototype.forEach.call(forms, enhance);
    }
  };

  /* ── Fənn → avtomatik qruplar (2026-12-01) ───────────────────────────────
     Seçilən fənnin qrupları (server JSON bloku `#emsCcSubjectGroups`) formada göstərilir. */
  function subjectRows(form) {
    var node = form.querySelector("#emsCcSubjectGroups");
    if (!node) return [];
    try {
      return JSON.parse(node.textContent) || [];
    } catch (err) {
      return [];
    }
  }

  function updateSubjectGroups(form) {
    var select = form.querySelector("[data-ems-cc-subject-select]");
    var box = form.querySelector("[data-ems-cc-groups]");
    var list = form.querySelector("[data-ems-cc-groups-list]");
    if (!select || !box || !list) return;
    var row = null;
    subjectRows(form).forEach(function (item) {
      if (item.id === select.value) row = item;
    });
    list.textContent = "";
    if (!row || !row.groups || !row.groups.length) {
      box.hidden = true;
      return;
    }
    row.groups.forEach(function (group) {
      var chip = document.createElement("span");
      chip.className = "ems-cc-groups__chip";
      chip.textContent = group.name;
      list.appendChild(chip);
    });
    box.hidden = false;
  }

  /* ── «Kimlər görür» → «Bütün universitet» təsdiqi ────────────────────────
     Ləğv edilsə seçim «Yalnız seçilmiş qruplar»-a qayıdır. */
  function confirmUniversity(radio) {
    var fieldset = radio.closest("[data-ems-cc-visibility]");
    if (!fieldset || radio.value !== "university" || !radio.checked) return;
    var revert = function () {
      var fallback = fieldset.querySelector('input[type="radio"][value="groups"]');
      if (fallback) fallback.checked = true;
    };
    var options = {
      title: fieldset.getAttribute("data-confirm-title") || "",
      body: fieldset.getAttribute("data-confirm-body") || "",
      confirmLabel: fieldset.getAttribute("data-confirm-label") || undefined,
    };
    if (window.EMSConfirm && typeof window.EMSConfirm.open === "function") {
      // Kurs modalı (z-index 1100) Bootstrap dialoqunun (1055) üstündədir — təsdiq açıq ikən onu qaldırırıq.
      document.body.classList.add("ems-cc-confirming");
      window.EMSConfirm.open(options).then(function (ok) {
        document.body.classList.remove("ems-cc-confirming");
        if (!ok) revert();
      });
    }
  }

  /* ── «Sertifikatlı kurs» açarı (2026-12-03) ──────────────────────────────
     Açar söndürülüdə ayarlar gizlənir (dəyərlər formada qalır — server yalnız açıq olanda yoxlayır). */
  function syncCertificate(form) {
    var box = form.querySelector("[data-ems-cc-cert]");
    var toggle = box && box.querySelector("[data-ems-cc-cert-toggle]");
    var body = box && box.querySelector("[data-ems-cc-cert-body]");
    if (!box || !toggle || !body) return;
    box.classList.toggle("is-on", toggle.checked);
    body.hidden = !toggle.checked;
  }

  if (!window.__emsCourseFormDelegates) {
    window.__emsCourseFormDelegates = true;
    document.addEventListener("change", function (event) {
      var target = event.target;
      if (!target || typeof target.closest !== "function") return;
      if (target.matches("[data-ems-cc-subject-select]")) {
        var form = target.closest("form");
        if (form) updateSubjectGroups(form);
      } else if (target.matches('[data-ems-cc-visibility] input[type="radio"]')) {
        confirmUniversity(target);
      } else if (target.matches("[data-ems-cc-cert-toggle]")) {
        var certForm = target.closest("form");
        if (certForm) syncCertificate(certForm);
      }
    });
  }

  function enhance(form) {
    if (form.dataset.emsCourseFormReady === "1") return;
    form.dataset.emsCourseFormReady = "1";
    initCover(form);
    initCounter(form);
    updateSubjectGroups(form);
    syncCertificate(form);
  }

  window.EMSCourseForm = EMSCourseForm;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      EMSCourseForm.init(document);
    });
  } else {
    EMSCourseForm.init(document);
  }
})(window, document);
