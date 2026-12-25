/* Sidebar, generic profile UI helpers, and legacy exam-code modal. */
(function (ns) {
    "use strict";

    ns.register(function installProfileUi(ctx) {
        function isMobileViewport() {
            return ctx.mobileMediaQuery.matches;
        }

        function syncSidebarToggleState() {
            if (!ctx.sidebar) {
                return;
            }

            var icon = ctx.toggleBtn ? ctx.toggleBtn.querySelector("i") : null;
            var isCollapsed = ctx.sidebar.classList.contains("collapsed");

            if (ctx.toggleBtn) {
                if (icon) {
                    icon.classList.toggle("fa-chevron-left", !isCollapsed);
                    icon.classList.toggle("fa-chevron-right", isCollapsed);
                }
                ctx.toggleBtn.title = isCollapsed ? ctx.sidebarExpandTitle : ctx.sidebarCollapseTitle;
                // A11y (Codex §19, 2026-09-13): ikon-düymənin adı və vəziyyəti
                // ekran oxuyucuya da çatsın — `title` tək başına oxunmur.
                ctx.toggleBtn.setAttribute("aria-label", ctx.toggleBtn.title);
                ctx.toggleBtn.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
            }

            if (ctx.mobileSidebarTrigger) {
                var showMobileTrigger = isCollapsed && isMobileViewport();
                ctx.mobileSidebarTrigger.classList.toggle("is-hidden", !showMobileTrigger);
                ctx.mobileSidebarTrigger.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
                ctx.mobileSidebarTrigger.setAttribute("aria-hidden", showMobileTrigger ? "false" : "true");
            }

            if (ctx.sidebarBackdrop) {
                ctx.sidebarBackdrop.classList.toggle("is-visible", isMobileViewport() && !isCollapsed);
            }

            document.body.classList.toggle("profile-sidebar-open-mobile", isMobileViewport() && !isCollapsed);
            // 2026-09-30: arxa səhifə kilidi (html+body, iOS, mövqe bərpası) — static/js/modal_scroll_lock.js.
            if (window.EMSScrollLock) { window.EMSScrollLock.set("profile-sidebar", isMobileViewport() && !isCollapsed, ctx.sidebar); }
        }

        var SIDEBAR_COLLAPSED_KEY = "profileSidebarCollapsed";

        function readPersistedSidebarCollapsed() {
            try {
                return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
            } catch (e) {
                return false;
            }
        }

        function writePersistedSidebarCollapsed(isCollapsed) {
            try {
                localStorage.setItem(SIDEBAR_COLLAPSED_KEY, isCollapsed ? "true" : "false");
            } catch (e) {
                /* fail-soft: private mode / dolu kvota */
            }
        }

        /* Codex audit §19 (2026-09-13): «İlk resize zamanı açıq sidebar».
           Yaddaş (localStorage) YALNIZ desktop seçimini saxlayır. Mobil
           off-canvas rejimində açıb-bağlamaq (trigger, backdrop, ESC, bölmə
           keçidi) desktop seçimini əzməməlidir — əvvəllər mobildə «bağla»
           `true` yazırdı və desktopa qayıdanda sidebar yığcam qalırdı. */
        function setSidebarCollapsed(isCollapsed, options) {
            if (!ctx.sidebar) {
                return;
            }
            var persist = !(options && options.persist === false) && !isMobileViewport();
            var wasCollapsed = ctx.sidebar.classList.contains("collapsed");
            ctx.sidebar.classList.toggle("collapsed", isCollapsed);
            if (persist) {
                writePersistedSidebarCollapsed(isCollapsed);
            }
            applySidebarCollapsedGroups(isCollapsed);
            syncSidebarToggleState();
            var manageFocus = !(options && options.focus === false);
            if (manageFocus && isMobileViewport() && wasCollapsed !== !!isCollapsed) {
                manageMobileSidebarFocus(isCollapsed);
            }
        }

        /* 2026-09-14 (audit FE-F16, WCAG 2.4.3): mobil off-canvas sidebar bir
           dialoq kimi davranır — açılanda fokus içəri (aktiv və ya ilk görünən
           link) keçir, bağlananda (ESC, backdrop, bölmə seçimi) açan düyməyə
           qayıdır. Bölmə keçidində `section_loader` əvvəlcə bölmə başlığına
           fokus verir; fokus artıq sidebar-dan kənardadırsa toxunulmur ki,
           FE-F5 düzəlişi (başlıq fokusu) əzilməsin. */
        function isRenderedForFocus(el) {
            if (!el || el.disabled || el.getAttribute("aria-hidden") === "true") {
                return false;
            }
            var details = el.closest ? el.closest("details") : null;
            while (details) {
                if (!details.open && details.querySelector("summary") !== el) {
                    return false;
                }
                details = details.parentElement ? details.parentElement.closest("details") : null;
            }
            return el.getClientRects().length > 0;
        }

        function focusFirstSidebarLink() {
            var active = ctx.sidebar.querySelector('.sidebar-menu-link[aria-current="page"]');
            if (isRenderedForFocus(active)) {
                active.focus({ preventScroll: true });
                return;
            }
            var candidates = ctx.sidebar.querySelectorAll(
                '.sidebar-menu-link, summary, a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
            );
            for (var i = 0; i < candidates.length; i += 1) {
                if (isRenderedForFocus(candidates[i])) {
                    candidates[i].focus({ preventScroll: true });
                    return;
                }
            }
        }

        function manageMobileSidebarFocus(isCollapsed) {
            try {
                if (!isCollapsed) {
                    focusFirstSidebarLink();
                    return;
                }
                var activeEl = document.activeElement;
                var focusIsLoose = !activeEl || activeEl === document.body;
                var trigger = ctx.mobileSidebarTrigger;
                if (trigger && (focusIsLoose || ctx.sidebar.contains(activeEl)) && isRenderedForFocus(trigger)) {
                    trigger.focus({ preventScroll: true });
                }
            } catch (e) {
                /* fail-soft: fokus idarəsi UI-ı heç vaxt sındırmamalıdır */
            }
        }

        /* Desktop ↔ mobil sərhədini keçəndə (matchMedia `change`):
             • desktopdan mobilə: açıq sidebar overlay kimi məzmunu ÖRTMƏSİN —
               off-canvas bağlanır, backdrop + body kilidi + aria-expanded
               sinxron olur (əvvəllər yalnız `syncSidebarToggleState` çağırılırdı
               və genişlənmiş sidebar backdrop ilə birlikdə açıq qalırdı);
             • mobildən desktopa: yadda saxlanan yığcam/geniş seçim bərpa olunur.
           Heç biri yaddaşa yazmır. */
        function handleViewportChange() {
            if (!ctx.sidebar) {
                return;
            }
            // Ölçü dəyişməsi istifadəçi əməli deyil — fokus daşınmır (FE-F16).
            if (isMobileViewport()) {
                setSidebarCollapsed(true, { persist: false, focus: false });
                return;
            }
            setSidebarCollapsed(readPersistedSidebarCollapsed(), { persist: false, focus: false });
        }

        /* ── Sidebar qrupları (nativ <details>) ──────────────────────────────
           2026-09-10: qruplar artıq SERVER tərəfdə render olunur. Əvvəllər bu
           funksiyalar düz siyahını yükləndikdən sonra akkordeona çevirirdi —
           yüklənmə sıçrayışı, JS-siz düz siyahı və qrupa aid olmayan bəndlərin
           yanlış qrupa düşməsi problemləri yaranırdı. İndi JS yalnız:
             • qrup başlığındakı sayğac/xəbərdarlıq nöqtəsini doldurur,
             • istifadəçinin açıb-bağladığını yadda saxlayır,
             • SPA keçidində aktiv bölmənin qrupunu açır,
             • yığcam rejimə keçəndə hamısını açır (bağlı `<details>`-in
               məzmununu CSS ilə göstərmək mümkün deyil), qayıdanda bərpa edir.
        */

        var SIDEBAR_GROUP_STATE_KEY = "profileSidebarGroups";

        function readSidebarGroupState() {
            try {
                var raw = localStorage.getItem(SIDEBAR_GROUP_STATE_KEY);
                var parsed = raw ? JSON.parse(raw) : null;
                return parsed && typeof parsed === "object" ? parsed : {};
            } catch (e) {
                return {};
            }
        }

        function writeSidebarGroupState(key, isOpen) {
            if (!key) {
                return;
            }
            try {
                var state = readSidebarGroupState();
                state[key] = isOpen;
                localStorage.setItem(SIDEBAR_GROUP_STATE_KEY, JSON.stringify(state));
            } catch (e) {
                /* fail-soft: private mode / dolu kvota */
            }
        }

        function sidebarGroupDetails(group) {
            return group ? group.querySelector("details.sidebar-group") : null;
        }

        /* Başlıqdakı meta: bənd sayı + (bağlı ikən) gözləyən nişan nöqtəsi. */
        function syncSidebarMenuGroupLayout(group) {
            if (!group) {
                return;
            }

            var meta = group.querySelector(".sidebar-menu-group-meta");
            if (!meta) {
                return;
            }

            var links = group.querySelectorAll(".sidebar-menu-group-items .sidebar-menu-link");
            var details = sidebarGroupDetails(group);
            var isOpen = Boolean(details && details.open);
            var hasAlert = false;

            group.querySelectorAll(".sidebar-menu-badge").forEach(function (badge) {
                if ((badge.textContent || "").trim() !== "") {
                    hasAlert = true;
                }
            });

            meta.textContent = isOpen ? "" : String(links.length);
            meta.classList.toggle("sidebar-menu-group-meta--alert", !isOpen && hasAlert);
        }

        function syncAllSidebarMenuGroupLayouts() {
            ctx.sidebarMenuGroups.forEach(syncSidebarMenuGroupLayout);
        }

        function setSidebarMenuGroupState(group, isOpen) {
            var details = sidebarGroupDetails(group);
            if (!details) {
                return;
            }
            details.open = Boolean(isOpen);
            syncSidebarMenuGroupLayout(group);
        }

        function openSidebarMenuGroupForSection(section) {
            if (!ctx.sidebarMenuGroups.length) {
                return;
            }

            var sectionLink = section && ctx.sidebar
                ? ctx.sidebar.querySelector('.sidebar-menu-link[data-section="' + section + '"]')
                : null;
            var targetGroup = sectionLink ? sectionLink.closest(".sidebar-menu-group") : null;

            ctx.sidebarMenuGroups.forEach(function (group) {
                group.classList.toggle("has-active", group === targetGroup);
            });

            if (targetGroup) {
                setSidebarMenuGroupState(targetGroup, true);
            }
            openActiveSidebarSubgroup();
        }

        /* Qrupun içindəki kateqoriya (iç-içə `<details>`, 2026-12-25): aktiv bəndinki açılır. */
        function openActiveSidebarSubgroup() {
            ctx.sidebar.querySelectorAll("details.sidebar-subgroup").forEach(function (details) {
                var isActive = details.querySelector(".sidebar-menu-link.active") !== null;
                details.classList.toggle("has-active", isActive);
                details.open = details.open || isActive;
            });
        }

        /* Uzun menyuda (RİM/rektor: 59 bənd, yığcam rejimdə 59 nişan) aktiv bənd
           görünən sahədən kənarda qala bilir. Sidebar öz sürüşmə sahəsi olduğuna
           görə YALNIZ onu sürüşdürürük — səhifə yerində qalır. */
        function scrollActiveSidebarLinkIntoView() {
            if (!ctx.sidebar) {
                return;
            }
            var activeLink = ctx.sidebar.querySelector(".sidebar-menu-link.active");
            if (!activeLink) {
                return;
            }
            window.requestAnimationFrame(function () {
                var box = activeLink.getBoundingClientRect();
                var frame = ctx.sidebar.getBoundingClientRect();
                if (box.top >= frame.top && box.bottom <= frame.bottom) {
                    return;
                }
                ctx.sidebar.scrollTop += box.top - frame.top - frame.height / 3;
            });
        }

        /* Yığcam rejim: bağlı `<details>` nişanlarını da gizlədir, ona görə
           keçiddə hamısı açılır və geri qayıdanda əvvəlki vəziyyət bərpa olunur. */
        function applySidebarCollapsedGroups(isCollapsed) {
            if (!ctx.sidebarMenuGroups.length) {
                return;
            }

            ctx.sidebar.querySelectorAll("details.sidebar-group, details.sidebar-subgroup").forEach(function (details) {
                if (isCollapsed) {
                    if (details.getAttribute("data-open-before-collapse") === null) {
                        details.setAttribute("data-open-before-collapse", details.open ? "1" : "0");
                    }
                    details.open = true;
                    return;
                }
                var previous = details.getAttribute("data-open-before-collapse");
                if (previous !== null) {
                    details.open = previous === "1";
                    details.removeAttribute("data-open-before-collapse");
                }
            });
            openActiveSidebarSubgroup(); // yığcam rejimdə bölmə dəyişibsə, bərpa onu bağlı qoymasın
            syncAllSidebarMenuGroupLayouts();
            scrollActiveSidebarLinkIntoView();
        }

        function initSidebarAccordionMenu() {
            if (!ctx.sidebar || ctx.sidebar.getAttribute("data-accordion-ready") === "1") {
                return;
            }

            ctx.sidebarMenuGroups = Array.from(ctx.sidebar.querySelectorAll(".sidebar-menu-group"));
            if (!ctx.sidebarMenuGroups.length) {
                ctx.sidebar.setAttribute("data-accordion-ready", "1");
                return;
            }

            var storedState = readSidebarGroupState();

            ctx.sidebarMenuGroups.forEach(function (group) {
                var details = sidebarGroupDetails(group);
                if (!details) {
                    return;
                }

                // Server DEFAULT-u yalnız istifadəçi həmin qrupu ƏVVƏLLƏR özü
                // açıb-bağlayıbsa əzilir (`storedState`-də açar var).
                var key = group.getAttribute("data-sidebar-group");
                if (key && Object.prototype.hasOwnProperty.call(storedState, key)) {
                    details.open = storedState[key] === true;
                }

                // Yaddaşa YALNIZ istifadəçinin öz kliki yazılır. `toggle` hadisəsi
                // proqram dəyişikliyində də atəşlənir (yığcam rejim bütün qrupları
                // məcburi açır) — ona qulaq assaq, istifadəçinin seçimi silinərdi.
                // `click` anında `details.open` HƏLƏ köhnə dəyərdir → tərsini yazırıq.
                var summary = details.querySelector(".sidebar-menu-group-toggle");
                if (summary) {
                    summary.addEventListener("click", function () {
                        writeSidebarGroupState(key, !details.open);
                    });
                }
                details.addEventListener("toggle", function () {
                    syncSidebarMenuGroupLayout(group);
                });
            });

            // «Harada olduğun» yaddaşdan asılı olmamalıdır: aktiv bölmənin
            // qrupu ilk yükləmədə də açılır (server `active` sinfini verir).
            var activeLink = ctx.sidebar.querySelector(".sidebar-menu-link.active[data-section]");
            openSidebarMenuGroupForSection(activeLink ? activeLink.getAttribute("data-section") : null);
            syncAllSidebarMenuGroupLayouts();

            if (ctx.sidebar.classList.contains("collapsed")) {
                applySidebarCollapsedGroups(true);
            }

            scrollActiveSidebarLinkIntoView();

            ctx.sidebar.setAttribute("data-accordion-ready", "1");
        }

        function updateSidebarActiveState(section) {
            /* ⚠️ 2026-09-09 (sahib: «2 hissə eyni anda aktiv göstərir»).
               `ctx.sidebarSectionLinks` YALNIZ `.js-profile-section-link`-ləri
               toplayır. Sidebar-da SPA olmayan bölmə linkləri də var (məs.
               «Jurnal bağlama») — onların `active` sinfini server render edir və
               SPA keçidi onu SİLƏ BİLMİRDİ, nəticədə iki bölmə eyni anda mavi
               qalırdı. Ona görə əvvəlcə sidebar-dakı BÜTÜN bölmə linklərindən
               `active` götürülür, sonra uyğun olan yenidən qoyulur. */
            /* 2026-10-21 («Sistem tənzimləmələri» alt səhifələri): bir bölmənin bir neçə alt bəndi ola bilər
               (eyni `data-section`, fərqli `data-section-sub`). Aktiv alt səhifəni render olunmuş PANEL deyir
               (`data-profile-section-sub`) — AJAX klik, geri/irəli və tam GET-də eyni mənbə. */
            var activePanel = ctx.sectionsHost
                ? ctx.sectionsHost.querySelector('[data-profile-section-panel="' + section + '"]')
                : null;
            var activeSub = activePanel ? (activePanel.getAttribute("data-profile-section-sub") || "") : "";
            function linkMatches(link) {
                if (link.getAttribute("data-section") !== section) {
                    return false;
                }
                var sub = link.getAttribute("data-section-sub");
                return sub === null || sub === activeSub;
            }
            if (ctx.sidebar) {
                ctx.sidebar.querySelectorAll(".sidebar-menu-link[data-section]").forEach(function (link) {
                    if (!linkMatches(link)) {
                        link.classList.remove("active");
                        link.removeAttribute("aria-current");
                    }
                });
            }
            ctx.sidebarSectionLinks.forEach(function (link) {
                var isMatch = linkMatches(link);
                link.classList.toggle("active", isMatch);
                // A11y (U18): aktiv bölmə screen-reader-ə "cari səhifə" kimi bildirilir.
                if (isMatch) {
                    link.setAttribute("aria-current", "page");
                } else {
                    link.removeAttribute("aria-current");
                }
                if (isMatch && ctx.sectionTitle) {
                    ctx.sectionTitle.textContent = link.getAttribute("data-title") || ctx.defaultSectionTitle;
                    // Brauzer tab-ı / tarixçə / ekran oxuyucu üçün sənəd başlığı da
                    // bölmə ilə dəyişir (QA 2026-09-05 P3-4).
                    var titleSuffix = ctx.profilePage ? ctx.profilePage.getAttribute("data-title-suffix") : "";
                    if (titleSuffix) {
                        document.title = ctx.sectionTitle.textContent + " - " + titleSuffix;
                    }
                }
            });
            openSidebarMenuGroupForSection(section);
        }

        function ensureModalRoot(modal) {
            if (!modal || !modal.parentElement || modal.parentElement === document.body) {
                return;
            }
            document.body.appendChild(modal);
        }

        function openCreatePostModal() {
            if (typeof window.openCreatePostModal === "function") {
                window.openCreatePostModal();
                return;
            }

            var createModal = document.getElementById("createModal");
            if (createModal) {
                ensureModalRoot(createModal);
                createModal.classList.add("active");
                document.body.style.overflow = "hidden";
                var createTitle = document.getElementById("createTitle");
                if (createTitle) {
                    createTitle.focus();
                }
            }
        }

        /* `form.js-profile-debounce-search` — 2026-10-14: vahid EMSSearchInput
           (1500 ms, ≥ 2 simvol, Enter, IME, dəyişməyən dəyər göndərilmir);
           göndəriş quiet bölmə yükləməsidir — input əvəzlənmir, fokus qalır.
           `data-debounce-ms` artıq nəzərə alınmır (hər yerdə eyni qayda). */
        function initDebouncedSearchForms() {
            window.EMSSearchInput.delegate('form.js-profile-debounce-search input[type="search"]', {
                onSearch: function (value, meta) {
                    if (meta.input.form) {
                        window.EMSSearchInput.submitForm(meta.input.form, { input: meta.input });
                    }
                }
            });
        }

        var backdrop = document.getElementById("exam-code-backdrop");
        var titleEl = document.getElementById("exam-code-title");
        var textEl = document.getElementById("exam-code-text");
        var slugInput = document.getElementById("exam-code-exam-slug");
        var codeInput = document.getElementById("exam-code-input");

        function openExamCodeModal(button) {
            if (!backdrop || !button || !slugInput || !codeInput) {
                return;
            }

            var slug = button.getAttribute("data-exam-slug");
            var examTitle = button.getAttribute("data-exam-title");

            slugInput.value = slug || "";
            if (titleEl) {
                titleEl.textContent = gettext("Giriş Kodu");
            }
            if (textEl) {
                var titleStrong = document.createElement("strong");
                titleStrong.textContent = '"' + (examTitle || "");
                var instruction = gettext('"</strong> imtahanına keçid üçün kodu yazın.').replace("</strong>", "");
                textEl.replaceChildren(titleStrong, document.createTextNode(instruction));
            }
            codeInput.value = "";

            backdrop.style.display = "flex";
            window.setTimeout(function () {
                backdrop.classList.add("show");
                codeInput.focus();
            }, 10);
        }

        function closeExamCodeModal() {
            if (!backdrop) {
                return;
            }

            backdrop.classList.remove("show");
            window.setTimeout(function () {
                backdrop.style.display = "none";
            }, 300);
        }

        ctx.isMobileViewport = isMobileViewport;
        ctx.setSidebarCollapsed = setSidebarCollapsed;
        ctx.syncAllSidebarMenuGroupLayouts = syncAllSidebarMenuGroupLayouts;
        ctx.initSidebarAccordionMenu = initSidebarAccordionMenu;
        ctx.updateSidebarActiveState = updateSidebarActiveState;

        // A11y (U18): server-render olunan ilkin aktiv linkə aria-current ver.
        if (ctx.sidebar) {
            ctx.sidebar.querySelectorAll(".js-profile-section-link.active").forEach(function (link) {
                link.setAttribute("aria-current", "page");
            });
        }
        ctx.ensureModalRoot = ensureModalRoot;
        ctx.openCreatePostModal = openCreatePostModal;
        ctx.initDebouncedSearchForms = initDebouncedSearchForms;

        if (ctx.sidebar) {
            if (ctx.toggleBtn) {
                ctx.toggleBtn.addEventListener("click", function () {
                    setSidebarCollapsed(!ctx.sidebar.classList.contains("collapsed"));
                });
            }

            if (readPersistedSidebarCollapsed()) {
                ctx.sidebar.classList.add("collapsed");
            }
            // Mobil görünüşdə ilk yükləmə: sidebar overlay kimi məzmunu örtməsin —
            // AJAX swap-dan sonrakı davranışla (section_loader → setSidebarCollapsed)
            // eyni. localStorage-a yazılmır ki, desktop seçimi pozulmasın (QA P2-1).
            if (isMobileViewport()) {
                ctx.sidebar.classList.add("collapsed");
            }
            syncSidebarToggleState();
        }

        if (ctx.mobileSidebarTrigger && ctx.sidebar) {
            ctx.mobileSidebarTrigger.addEventListener("click", function () {
                setSidebarCollapsed(false);
            });
            /* Mobil qabıq 2026-10-19: kənar dil-düymə aşağı sürüşəndə kənara çəkilir (mətnin ilk
               14px-ni örtməsin), yuxarı sürüşəndə və səhifə başında qayıdır (AI düyməsi ilə eyni). */
            var trigger = ctx.mobileSidebarTrigger, lastY = window.pageYOffset || 0, tuckRaf = 0;
            window.addEventListener("scroll", function () {
                if (tuckRaf) return;
                tuckRaf = window.requestAnimationFrame(function () {
                    tuckRaf = 0;
                    var y = window.pageYOffset || 0, delta = y - lastY;
                    if (Math.abs(delta) < 8) return;
                    lastY = y;
                    trigger.classList.toggle("is-tucked", isMobileViewport() && delta > 0 && y > 40);
                });
            }, { passive: true });
        }

        if (ctx.sidebarBackdrop && ctx.sidebar) {
            ctx.sidebarBackdrop.addEventListener("click", function () {
                if (isMobileViewport()) {
                    setSidebarCollapsed(true);
                }
            });
        }

        if (typeof ctx.mobileMediaQuery.addEventListener === "function") {
            ctx.mobileMediaQuery.addEventListener("change", handleViewportChange);
        } else if (typeof ctx.mobileMediaQuery.addListener === "function") {
            ctx.mobileMediaQuery.addListener(handleViewportChange);
        }

        if (backdrop) {
            backdrop.addEventListener("click", function (event) {
                if (event.target === backdrop) {
                    closeExamCodeModal();
                }
            });
        }

        if (codeInput) {
            codeInput.addEventListener("input", function () {
                this.value = this.value.replace(/[^0-9]/g, "");
            });
        }

        window.openExamCodeModal = openExamCodeModal;
        window.closeExamCodeModal = closeExamCodeModal;
    });
})(window.EMSProfile = window.EMSProfile || {});
