(() => {
    "use strict";
    // Bölmə AJAX ilə yenidən yüklənəndə skript təkrar icra oluna bilər — dinləyicilər document-dədir, bir dəfə bağla.
    if (window.__emsFaqBound) return;
    window.__emsFaqBound = true;

    let timer;
    let pending;
    const inlineState = new WeakMap();
    const motion = new WeakMap();
    const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    /* ── Axtarış vurğusu (sahib 2026-11-29). Uyğunluq qaydası EMSSearch-dəndir (az/ing hərf
       tolerantlığı: e/ə, i/ı/İ, o/ö, u/ü, c/ç, s/ş, g/ğ) — yeni qatlama YAZILMIR. Server
       sıralaması kök/şəkilçi tanıyır, ona görə uzun söz kökü (≈60 %) ilə vurğulanır. */
    const STOP = new Set("ve ile ucun bu bir ne nece niye harada harda haradan hardan hara men mene olar mi".split(" "));

    function highlightPattern(query) {
        const search = window.EMSSearch;
        if (!search || !query) return null;
        const parts = search.tokens(query)
            .filter(token => token.length >= 3 && !STOP.has(search.fold(token).toLowerCase()))
            .map(token => {
                const chars = Array.from(token);
                const size = chars.length <= 4 ? chars.length : Math.max(4, Math.ceil(chars.length * 0.6));
                return search.pattern(chars.slice(0, size).join(""));
            });
        // Kökdən sonra sözün qalanı da vurğulanır («nümayən» → «nümayəndəsini»).
        return parts.length ? new RegExp("(?:" + parts.join("|") + ")[^\\s.,;:!?()«»\"'“”/]*", "gi") : null;
    }

    function highlight(scope, query) {
        scope.querySelectorAll("mark.ems-faq-hit").forEach(mark => mark.replaceWith(...mark.childNodes));
        scope.querySelectorAll(".ems-faq-question strong, .ems-faq-steps li").forEach(node => node.normalize());
        const rx = highlightPattern(query);
        if (!rx) return;
        scope.querySelectorAll(".ems-faq-question strong, .ems-faq-steps li").forEach(node => {
            const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
            const texts = [];
            while (walker.nextNode()) texts.push(walker.currentNode);
            texts.forEach(text => {
                rx.lastIndex = 0;
                const value = text.nodeValue;
                if (!rx.test(value)) return;
                rx.lastIndex = 0;
                const frag = document.createDocumentFragment();
                let last = 0;
                for (const match of value.matchAll(rx)) {
                    if (!match[0]) continue;
                    frag.append(value.slice(last, match.index));
                    const mark = document.createElement("mark");
                    mark.className = "ems-faq-hit";
                    mark.textContent = match[0];
                    frag.append(mark);
                    last = match.index + match[0].length;
                }
                frag.append(value.slice(last));
                text.replaceWith(frag);
            });
        });
    }

    function currentQuery(panel) {
        return panel.querySelector('[name="faq_q"]')?.value.trim() || "";
    }

    function syncClear(form) {
        const clear = form?.querySelector("[data-faq-clear]");
        if (clear) clear.hidden = !form.querySelector('[name="faq_q"]').value;
    }

    /* ── Hamar açılıb-bağlanma: <details> hündürlüyü WAAPI ilə (CSP-yə uyğun, inline style yoxdur). */
    function animateDetails(details, opening) {
        const summary = details.querySelector(":scope > summary");
        motion.get(details)?.cancel();
        if (reducedMotion() || !details.animate) {
            details.open = opening;
            return;
        }
        const from = details.getBoundingClientRect().height;
        if (opening) details.open = true;
        const to = opening ? details.getBoundingClientRect().height : summary.getBoundingClientRect().height;
        details.classList.add("is-animating");
        details.classList.toggle("is-closing", !opening);
        const animation = details.animate(
            [{height: from + "px"}, {height: to + "px"}],
            {duration: Math.min(320, Math.max(180, Math.abs(to - from) * 0.6)), easing: "cubic-bezier(.2, .8, .2, 1)"},
        );
        motion.set(details, animation);
        animation.onfinish = () => {
            if (!opening) details.open = false;
            details.classList.remove("is-animating", "is-closing");
            motion.delete(details);
        };
        animation.oncancel = () => details.classList.remove("is-animating", "is-closing");
    }

    document.addEventListener("click", event => {
        const summary = event.target.closest?.(".ems-faq-item > summary, .ems-faq-chapters > summary");
        if (!summary || event.defaultPrevented || !summary.closest("[data-faq-panel], .ems-faq")) return;
        if (event.target.closest("a, button, input")) return;
        event.preventDefault();
        const details = summary.parentElement;
        const opening = !details.open || details.classList.contains("is-closing");
        animateDetails(details, opening);
    });

    function stopVideo(video) {
        const speaker = video.closest(".ems-faq-media");
        video.pause();
        video.removeAttribute("src");
        video.load();
        video.remove();
        if (speaker) speaker.querySelector("[data-faq-watch]").hidden = false;
    }

    function cancelSearch() {
        clearTimeout(timer);
        if (pending) pending.abort();
    }

    function formUrl(form) {
        const url = new URL(form.action, location.href);
        url.search = new URLSearchParams(new FormData(form)).toString();
        return url;
    }

    function explicitTime(button, chapter) {
        if (chapter) return {start: chapter.dataset.faqSeek};
        if (button.hasAttribute("data-faq-exact") || button.hasAttribute("data-faq-match")) {
            return {start: button.dataset.start};
        }
        return null;
    }

    function updateShortcuts(panel) {
        const film = window.EMSFaqFilm?.find(panel);
        if (!film) return;
        panel.querySelectorAll("[data-faq-shortcut]").forEach(shortcut => {
            const watch = shortcut.closest(".ems-faq-result").querySelector("[data-faq-watch]");
            const time = film.questionTime(watch, explicitTime(watch));
            if (time) {
                shortcut.querySelector("[data-shortcut-time]").textContent = time.stamp;
                shortcut.setAttribute("aria-label", watch.getAttribute("aria-label") + " · " + time.stamp);
            }
        });
    }

    async function showResults(panel, url, moveFocus) {
        cancelSearch();
        const controller = new AbortController();
        pending = controller;
        const results = panel.querySelector("[data-faq-results]");
        const retry = panel.querySelector("[data-faq-retry]");
        const endpoint = new URL(panel.dataset.resultsUrl, location.href);
        endpoint.search = url.search;
        endpoint.searchParams.set("faq_results", "1");
        results.setAttribute("aria-busy", "true");
        panel.querySelector("[data-faq-search]")?.classList.add("is-loading");
        retry.hidden = true;
        try {
            const response = await fetch(endpoint, {
                signal: controller.signal,
                credentials: "same-origin",
                headers: {"X-Requested-With": "XMLHttpRequest"},
            });
            if (response.status === 409) {
                const payload = await response.json();
                if (controller.signal.aborted || !panel.isConnected) return;
                if (payload.view_as_ended === true && payload.redirect) {
                    const target = new URL(payload.redirect, location.origin);
                    if (target.origin === location.origin) {
                        panel.querySelectorAll("video").forEach(video => video.pause());
                        panel.remove();
                        location.assign(target.pathname + target.search);
                        return;
                    }
                }
            }
            if (!response.ok || response.redirected) throw new Error("faq unavailable");
            const html = await response.text();
            if (controller.signal.aborted || !panel.isConnected) return;
            results.querySelectorAll("video").forEach(stopVideo);
            results.innerHTML = html;
            panel.querySelector('[name="faq_q"]').value = url.searchParams.get("faq_q") || "";
            const topic = panel.querySelector('[name="faq_topic"]');
            if (topic) {
                topic.value = url.searchParams.get("faq_topic") || "";
                topic.disabled = !topic.value;
            }
            history.replaceState(history.state, "", url);
            syncClear(panel.querySelector("[data-faq-search]"));
            highlight(results, url.searchParams.get("faq_q") || "");
            updateShortcuts(panel);
            if (moveFocus) (results.querySelector("#faq-guide > summary") || results.querySelector("[data-faq-count]"))?.focus();
        } catch (error) {
            if (!controller.signal.aborted && panel.isConnected) {
                retry.querySelector("a").href = url;
                retry.hidden = false;
            }
        } finally {
            if (pending === controller) {
                results.removeAttribute("aria-busy");
                panel.querySelector("[data-faq-search]")?.classList.remove("is-loading");
                pending = null;
            }
        }
    }

    document.addEventListener("input", event => {
        if (event.target.matches("[data-faq-chapter-search]")) {
            const words = value => value.toLocaleLowerCase("az").replace(/ə/g, "e").replace(/ı/g, "i").normalize("NFD").replace(/\p{M}/gu, "");
            const terms = words(event.target.value).trim().split(/\s+/);
            event.target.closest(".ems-faq-chapters").querySelectorAll("li").forEach(row => {
                row.hidden = !terms.every(term => words(row.textContent).includes(term));
            });
            return;
        }
        const form = event.target.closest("[data-faq-search]");
        if (!form) return;
        cancelSearch();
        syncClear(form);
        const panel = form.closest("[data-faq-panel]");
        timer = setTimeout(() => {
            if (panel.isConnected) showResults(panel, formUrl(form), false);
        }, 250);
    });

    function clearSearch(form) {
        const input = form.querySelector('[name="faq_q"]');
        input.value = "";
        syncClear(form);
        input.focus();
        showResults(form.closest("[data-faq-panel]"), formUrl(form), false);
    }

    document.addEventListener("click", event => {
        const clear = event.target.closest?.("[data-faq-clear]");
        if (!clear) return;
        const form = clear.closest("[data-faq-search]");
        if (form) clearSearch(form);
    });

    document.addEventListener("keydown", event => {
        if (event.key !== "Escape" || !event.target.matches?.('[data-faq-search] [name="faq_q"]') || !event.target.value) return;
        event.preventDefault();
        clearSearch(event.target.closest("[data-faq-search]"));
    });

    /* «Daha N sual göstər» — növbəti səhifəni mövcud siyahının ALTINA əlavə edir (URL dəyişmir). */
    async function loadMore(link) {
        const panel = link.closest("[data-faq-panel]");
        const results = panel?.querySelector("[data-faq-results]");
        if (!results || link.getAttribute("aria-busy") === "true") return;
        cancelSearch();
        const endpoint = new URL(panel.dataset.resultsUrl, location.href);
        endpoint.search = new URL(link.href, location.href).search;
        endpoint.searchParams.set("faq_results", "1");
        endpoint.searchParams.set("faq_more", "1");
        link.setAttribute("aria-busy", "true");
        try {
            const response = await fetch(endpoint, {credentials: "same-origin", headers: {"X-Requested-With": "XMLHttpRequest"}});
            if (!response.ok || response.redirected) throw new Error("faq unavailable");
            const holder = document.createElement("template");
            holder.innerHTML = await response.text();
            if (!panel.isConnected) return;
            const fresh = [...holder.content.querySelectorAll("[data-faq-result]")];
            const list = results.querySelector("[data-faq-list]");
            fresh.forEach(row => row.classList.add("is-new"));
            list.append(...fresh);
            const count = holder.content.querySelector("[data-faq-count]");
            if (count) results.querySelector("[data-faq-count]")?.replaceWith(count);
            const foot = holder.content.querySelector("[data-faq-foot]");
            const oldFoot = results.querySelector("[data-faq-foot]");
            if (foot) oldFoot?.replaceWith(foot);
            else oldFoot?.remove();
            fresh.forEach(row => highlight(row, currentQuery(panel)));
            updateShortcuts(panel);
            fresh[0]?.querySelector("summary")?.focus({preventScroll: true});
        } catch (error) {
            location.assign(link.href);
        } finally {
            link.removeAttribute("aria-busy");
        }
    }

    document.addEventListener("click", event => {
        const more = event.target.closest?.("[data-faq-more]");
        if (!more || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
        if (!more.closest("[data-faq-panel]")) return;
        event.preventDefault();
        loadMore(more);
    }, true);

    document.addEventListener("submit", event => {
        const form = event.target.closest("[data-faq-search]");
        if (!form) return;
        event.preventDefault();
        showResults(form.closest("[data-faq-panel]"), formUrl(form), true);
    });

    // The generic cabinet navigation also delegates clicks. Claim only FAQ result links
    // during capture, including when this section's scripts were loaded by AJAX later.
    document.addEventListener("click", event => {
        const page = event.target.closest("[data-faq-page]");
        if (!page || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
        const panel = page.closest("[data-faq-panel]");
        if (!panel) return;
        event.preventDefault();
        showResults(panel, new URL(page.href), true);
    }, true);

    function playInline(button, start) {
        const media = button.closest(".ems-faq-media");
        let video = media.querySelector("video");
        if (!video) {
            video = document.createElement("video");
            video.controls = true;
            video.playsInline = true;
            video.preload = "none";
            video.tabIndex = 0;
            video.setAttribute("aria-label", button.getAttribute("aria-label"));
            if (button.dataset.track) {
                const track = document.createElement("track");
                track.kind = "captions";
                track.srclang = "az";
                track.label = button.dataset.language;
                track.src = button.dataset.track;
                video.append(track);
            }
            button.after(video);
            button.hidden = true;
            video.src = button.dataset.src;
        }
        const revision = (inlineState.get(video) || 0) + 1;
        inlineState.set(video, revision);
        const seek = () => {
            if (video.isConnected && inlineState.get(video) === revision) video.currentTime = start;
        };
        if (video.readyState >= 1) seek();
        else video.addEventListener("loadedmetadata", seek, {once: true});
        video.focus();
        video.play().catch(() => {});
    }

    document.addEventListener("click", event => {
        const browse = event.target.closest("[data-faq-open-chapters]");
        if (browse) {
            const watch = browse.closest(".ems-faq-media").querySelector("[data-faq-watch]");
            window.EMSFaqFilm?.find(browse.closest("[data-faq-panel]"))?.browseQuestion(watch);
            return;
        }
        const chapter = event.target.closest("[data-faq-seek]");
        const shortcut = event.target.closest("[data-faq-shortcut]");
        const scope = chapter?.closest(".ems-faq-media") || shortcut?.closest(".ems-faq-result");
        const button = scope?.querySelector("[data-faq-watch]") || event.target.closest("[data-faq-watch]");
        if (!button) return;
        const panel = button.closest("[data-faq-panel]");
        const active = button.closest(".ems-faq-media").querySelector("video");
        document.querySelectorAll(".ems-faq-media video").forEach(video => {
            if (video !== active) stopVideo(video);
        });
        const exact = explicitTime(button, chapter);
        if (window.EMSFaqFilm?.find(panel)?.openQuestion(button, exact)) {
            if (active) stopVideo(active);
            return;
        }
        if (shortcut) button.closest("[data-faq-item]").open = true;
        panel?.querySelector("[data-film-screen] video")?.pause();
        playInline(button, Number(exact ? exact.start : button.dataset.start) || 0);
    });

    document.addEventListener("toggle", event => {
        const item = event.target;
        if (!item.matches?.("[data-faq-item]") || item.open) return;
        const video = item.querySelector("video");
        if (video) stopVideo(video);
    }, true);

    const mount = () => document.querySelectorAll("[data-faq-panel]").forEach(panel => {
        updateShortcuts(panel);
        syncClear(panel.querySelector("[data-faq-search]"));
        highlight(panel.querySelector("[data-faq-results]") || panel, currentQuery(panel));
    });
    document.addEventListener("profile:section:loaded", mount);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, {once: true});
    else mount();
})();
