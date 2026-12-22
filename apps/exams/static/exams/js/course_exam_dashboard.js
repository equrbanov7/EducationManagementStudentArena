/* course_exam_dashboard.js — kurs imtahanı paneli: redaktor modalı (AJAX forma
 * yükləmə/göndərmə), imtahan bağla/ayır, axtarış. Forma köməkçiləri
 * (axtarışlı select, qrup→tələbə sinxronu, giriş/növ pilləri) 2026-09-21-də
 * `course_exam_dashboard_form.js`-ə çıxarıldı (modul ölçü büdcəsi) və
 * `window.EMSCourseExamDashboard.form` üzərindən `bindEditorForm()`-da oxunur.
 */
(function () {
  if (window._COURSE_EXAM_DASHBOARD_INIT) {
    return;
  }
  window._COURSE_EXAM_DASHBOARD_INIT = true;

  // Tolerant axtarış (EMSSearch: az↔en hərfləri, «234king» → «234 K ing»).
  // «İ».toLowerCase() = «i» + U+0307 (birləşən nöqtə) — mətndən atılır.
  function searchMatcher(query) {
    var q = String(query || "").trim();
    var m = window.EMSSearch ? window.EMSSearch.matcher(q) : null;
    var low = q.toLowerCase();
    return function (text) {
      var t = String(text || "").replace(/\u0307/g, "");
      return m ? m(t) : !low || t.toLowerCase().indexOf(low) !== -1;
    };
  }

  function init() {
    var configElement = document.getElementById("courseExamDashboardConfig");
    if (!configElement || !window.bootstrap) {
      return;
    }

    var editorModalElement = document.getElementById("courseExamEditorModal");
    var editorModalTitle = document.getElementById("courseExamEditorModalTitle");
    var editorModalBody = document.getElementById("courseExamEditorModalBody");
    var searchInput = document.getElementById("examSearchInput");
    var editorModal = editorModalElement ? window.bootstrap.Modal.getOrCreateInstance(editorModalElement) : null;
    // «Mövcud imtahanı əlaqələndir» dialoqu (2026-10-17): Bootstrap modal → ortaq `EMSOverlay`.
    var linkModalElement = document.getElementById("linkExamModal");
    var submitInFlight = false;
    var config = configElement.dataset;

    // Fon sürüşməsini bloklamaq — Bootstrap-ın `body.modal-open` kilidi bəzi
    // SPA-scroll kontekstlərində fonu tam saxlamır (bax exam_wizard.css:109
    // `html.exam-modal-open`). `examCreateEditModal`-ın öz JS-i (entry.js) bu
    // kilidi qoyur, bu modal isə QOYMURDU — nəticədə sehrbaz açıq olanda
    // arxa səhifə hələ də scroll oluna bilirdi (2026-08-01 hesabatı: "çöldən
    // scroll edəndə fərqli davranır").
    if (editorModalElement) {
      editorModalElement.addEventListener("shown.bs.modal", function () {
        document.documentElement.classList.add("exam-modal-open");
      });
      editorModalElement.addEventListener("hidden.bs.modal", function () {
        document.documentElement.classList.remove("exam-modal-open");
      });
    }

    function loadingMarkup() {
      return '<div class="create-exam-modal-loading skeleton" aria-busy="true" role="status"><span class="visually-hidden">' + (config.loadingText || "Yuklenir...") + '</span><div class="skeleton-line skeleton-line--lg"></div><div class="skeleton-line"></div><div class="skeleton-line"></div><div class="skeleton-line skeleton-line--sm"></div><div class="skeleton-line skeleton-line--lg"></div><div class="skeleton-line"></div></div>';
    }

    function errorMarkup() {
      return '<div class="create-exam-modal-error">' + (config.loadErrorText || "Form yuklenmedi.") + "</div>";
    }

    function buildModalUrl(url) {
      var parsedUrl = new URL(url, window.location.origin);
      parsedUrl.searchParams.set("modal", "1");
      return parsedUrl.pathname + parsedUrl.search;
    }

    function bindEditorForm() {
      if (!editorModalBody) {
        return;
      }

      var form = editorModalBody.querySelector("#createExamModalForm");
      var closeButton = editorModalBody.querySelector(".js-close-create-exam");
      if (closeButton) {
        closeButton.addEventListener("click", function () {
          editorModal.hide();
        });
      }
      if (!form) {
        return;
      }

      // Forma köməkçiləri ayrı fayldadır (course_exam_dashboard_form.js, 2026-09-21
      // bölgüsü); çağırış anında (fetch-dən sonra) həll olunur — null-safe.
      var helpers = window.EMSCourseExamDashboard && window.EMSCourseExamDashboard.form;
      if (helpers) {
        helpers.initExamTypePicker(form);
        helpers.initAccessToggle(form);
        var groupSelector = helpers.initSearchableSelect(form, {
          selectName: "allowed_groups",
          listSelector: "#createExamGroupsList",
          searchSelector: "#createExamGroupsSearch",
          counterSelector: "#createExamGroupsCount"
        });
        var userSelector = helpers.initSearchableSelect(form, {
          selectName: "allowed_users",
          listSelector: "#createExamUsersList",
          searchSelector: "#createExamUsersSearch",
          counterSelector: "#createExamUsersCount"
        });
        helpers.initGroupUserSelectionSync(form, groupSelector, userSelector);
      }

      // Paylaşılan modullar (varsa): fənn axtarışlı select + final/midterm
      // sahə görünürlüyü.
      var shared = window.EMSExamCreateEditModal;
      if (shared && shared.subjectSelect && typeof shared.subjectSelect.init === "function") {
        shared.subjectSelect.init(form);
      }
      if (shared && shared.retakeStudents) {
        shared.retakeStudents.init(form);
      }
      if (shared && shared.toggles && typeof shared.toggles.initCategoryVisibility === "function") {
        shared.toggles.initCategoryVisibility(form);
      }

      form.addEventListener("submit", function (event) {
        event.preventDefault();
        if (submitInFlight) {
          return;
        }

        submitInFlight = true;
        var submitButton = form.querySelector('button[type="submit"]');
        var originalSubmitText = submitButton ? submitButton.innerHTML : "";
        if (submitButton) {
          submitButton.disabled = true;
          submitButton.innerHTML = config.submittingText || "Yaddash saxlanilir...";
        }

        fetch(form.getAttribute("action"), {
          method: "POST",
          body: new FormData(form),
          headers: {
            "X-Requested-With": "XMLHttpRequest"
          }
        })
          .then(function (response) {
            var contentType = response.headers.get("content-type") || "";
            if (response.ok && contentType.indexOf("application/json") !== -1) {
              return response.json().then(function (data) {
                if (data.success) {
                  editorModal.hide();
                  window.location.href = config.reloadUrl || window.location.href;
                  return null;
                }

                if (data.html) {
                  editorModalBody.innerHTML = data.html;
                  bindEditorForm();
                }
                return null;
              });
            }

            if (contentType.indexOf("application/json") !== -1) {
              return response.json().then(function (data) {
                if (data.html) {
                  editorModalBody.innerHTML = data.html;
                  bindEditorForm();
                  return null;
                }
                editorModalBody.innerHTML = errorMarkup();
                return null;
              });
            }

            return response.text().then(function (html) {
              editorModalBody.innerHTML = html || errorMarkup();
              bindEditorForm();
            });
          })
          .catch(function () {
            editorModalBody.innerHTML = errorMarkup();
          })
          .finally(function () {
            submitInFlight = false;
            if (submitButton) {
              submitButton.disabled = false;
              submitButton.innerHTML = originalSubmitText;
            }
          });
      });
    }

    function openEditorModal(trigger) {
      if (!editorModal || !editorModalBody || !editorModalTitle || !trigger) {
        return;
      }

      if (linkModalElement && window.EMSOverlay) {
        window.EMSOverlay.close(linkModalElement);
      }

      var targetUrl = trigger.getAttribute("data-url");
      if (!targetUrl) {
        return;
      }

      editorModalTitle.textContent = trigger.getAttribute("data-modal-title") || config.createTitle || "";
      editorModalBody.innerHTML = loadingMarkup();
      editorModal.show();

      fetch(buildModalUrl(targetUrl), {
        headers: {
          "X-Requested-With": "XMLHttpRequest"
        }
      })
        .then(function (response) {
          if (!response.ok) {
            throw new Error("modal load failed");
          }
          return response.text();
        })
        .then(function (html) {
          editorModalBody.innerHTML = html;
          bindEditorForm();
        })
        .catch(function () {
          editorModalBody.innerHTML = errorMarkup();
        });
    }

    function showError(message) {
      window.EMSToast.show((config.errorPrefix || "") + (message || ""), "error");
    }

    function postExamAction(url, examId) {
      return fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRFToken": document.querySelector('[name=csrfmiddlewaretoken]')?.value || "",
          "X-Requested-With": "XMLHttpRequest"
        },
        body: JSON.stringify({ exam_id: examId })
      }).then(function (response) {
        return response.json();
      });
    }

    function unlinkExam(trigger) {
      var examId = trigger.getAttribute("data-exam-id");
      if (!examId || !config.unlinkUrl) {
        return;
      }

      var performUnlink = function () {
        return postExamAction(config.unlinkUrl, examId)
          .then(function (data) {
            if (data.success) {
              window.location.href = config.reloadUrl || window.location.href;
              return true;
            }
            showError(data.error);
            return false;
          })
          .catch(function () {
            showError("");
            return false;
          });
      };

      if (typeof window.openActionConfirmModal === "function") {
        window.openActionConfirmModal({
          title: trigger.textContent.trim() || config.unlinkTitle || "",
          message: config.unlinkConfirm || "",
          confirmLabel: trigger.textContent.trim() || config.unlinkTitle || "",
          confirmButtonClass: "btn btn-danger",
          onConfirm: performUnlink
        });
        return;
      }

      // 2026-09-14 (audit FE-F19): native confirm() → EMSConfirm; ləğv = sorğu yoxdur.
      window.EMSConfirm.open({ body: config.unlinkConfirm || "", danger: true }).then(function (ok) { if (ok) performUnlink(); });
    }

    function linkExam(trigger) {
      var examId = trigger.getAttribute("data-exam-id");
      if (!examId || !config.linkUrl) {
        return;
      }

      postExamAction(config.linkUrl, examId)
        .then(function (data) {
          if (data.success) {
            window.location.href = config.reloadUrl || window.location.href;
            return;
          }
          showError(data.error);
        })
        .catch(function () {
          showError("");
        });
    }

    if (searchInput) {
      searchInput.addEventListener("input", function () {
        var match = searchMatcher(searchInput.value);
        document.querySelectorAll(".exam-search-item").forEach(function (item) {
          item.hidden = !match(item.textContent);
        });
      });
    }

    document.addEventListener("click", function (event) {
      var editorTrigger = event.target.closest(".js-open-course-exam-editor");
      if (editorTrigger) {
        event.preventDefault();
        openEditorModal(editorTrigger);
        return;
      }

      var linkTrigger = event.target.closest(".js-link-exam");
      if (linkTrigger) {
        event.preventDefault();
        linkExam(linkTrigger);
        return;
      }

      var unlinkTrigger = event.target.closest(".js-unlink-exam");
      if (unlinkTrigger) {
        event.preventDefault();
        unlinkExam(unlinkTrigger);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
