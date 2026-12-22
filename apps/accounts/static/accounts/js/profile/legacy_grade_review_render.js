/**
 * «Köçürülmüş nəticələrin dəqiqləşdirilməsi» — SAF RENDER alt modulu.
 *
 * `window.EMSLegacyReviewRender` altında yalnız «data → DOM» funksiyaları var:
 * vəziyyət (state) və şəbəkə çağırışı YOXDUR. Əsas modul onu null-safe çağırır,
 * ona görə yüklənmə sırası pozulsa da bölmə çökmür.
 *
 * Niyə ayrı fayl? Modul ölçü büdcəsi (SOFT_CAP = 600 sətir) + iş bölgüsü:
 * saf render ayrıca test edilir, əsas modul isə vəziyyəti saxlayır.
 *
 * ⚠️ MƏTN HƏMİŞƏ `textContent` ilə yazılır. Sətirlərdə tələbə adı, köhnə jurnal
 * referansı və operator qeydi var — `innerHTML` burada XSS qapısı olardı.
 */
(function () {
    "use strict";

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text !== undefined && text !== null) {
            node.textContent = String(text);
        }
        return node;
    }

    /** Skeleton — «boş cədvəl» təəssüratının qarşısını alır. */
    function skeleton(body, columns, rows) {
        if (!body) {
            return;
        }
        body.innerHTML = "";
        for (var i = 0; i < (rows || 5); i += 1) {
            var tr = document.createElement("tr");
            for (var c = 0; c < columns; c += 1) {
                var td = document.createElement("td");
                td.appendChild(el("div", "lgr-skel"));
                tr.appendChild(td);
            }
            body.appendChild(tr);
        }
    }

    function message(body, columns, text) {
        if (!body) {
            return;
        }
        body.innerHTML = "";
        var tr = document.createElement("tr");
        var td = document.createElement("td");
        td.colSpan = columns;
        td.className = "lgr-empty";
        td.textContent = text || "";
        tr.appendChild(td);
        body.appendChild(tr);
    }

    /** KPI kartına dəyər yaz — kart yoxdursa səssizcə keç. */
    function setKpi(key, value) {
        var host = document.querySelector('.lgr [data-ems-kpi-key="' + key + '"] .ems-kpi__value');
        if (host) {
            host.textContent = String(value);
        }
    }

    /** Kateqoriya çipləri — say + şiddət rəngi; klik süzgəci dəyişir. */
    function categories(host, rows, active, onToggle) {
        if (!host) {
            return;
        }
        host.innerHTML = "";
        (rows || []).forEach(function (row) {
            // Bu görünüşdə heç bir sətri olmayan kateqoriya çipi göstərilmir (seçilibsə qalır,
            // ki, istifadəçi onu söndürə bilsin) — məs. «Arayış üçün»-də canlı bal fərqi olmur.
            if (!Number(row.total) && active.indexOf(row.code) === -1) {
                return;
            }
            var chip = el("button", "lgr-chip is-" + row.severity);
            // Uzun kateqoriya adı çipi bir neçə sətrə açırdı (sahib, 2026-09-09):
            // mətn tək sətirdə kəsilir, tam adı tooltip-də qalır.
            chip.title = row.label + (row.hint ? " — " + row.hint : "");
            chip.type = "button";
            chip.title = row.hint || "";
            chip.setAttribute("aria-pressed", active.indexOf(row.code) === -1 ? "false" : "true");
            if (active.indexOf(row.code) !== -1) {
                chip.classList.add("is-active");
            }
            chip.appendChild(el("span", "lgr-chip__label", row.label));
            chip.appendChild(el("span", "lgr-chip__count", row.total));
            // Baxılmışların sayı ayrıca göstərilir: operator hansı kateqoriyada
            // işin bitdiyini bir baxışda görsün.
            chip.appendChild(el("span", "lgr-chip__done", "· " + row.reviewed));
            chip.addEventListener("click", function () {
                onToggle(row.code);
            });
            host.appendChild(chip);
        });
    }

    /** İrəliləyiş — KPI rəqəmləri + «N / M baxılıb» + zolaq.
     *
     * 2026-09-10 redizayn: rəqəmlər bölmənin başındakı `ems-kpi` kartlarına da
     * yazılır (`[data-ems-kpi-key]`). Kartlar YOXDURSA (köhnə markup) heç nə
     * baş vermir — funksiya geriyə uyğundur. */
    function progress(fill, text, data, labels) {
        if (!data) {
            return;
        }
        var total = Number(data.total || 0);
        var reviewed = Number(data.reviewed || 0);
        var pct = Number(data.percent || 0);
        setKpi("total", total);
        setKpi("reviewed", reviewed);
        setKpi("pending", Math.max(total - reviewed, 0));
        setKpi("percent", pct + "%");
        if (fill) {
            fill.style.width = String(pct) + "%";
        }
        if (text) {
            text.textContent =
                String(data.reviewed || 0) +
                " / " +
                String(data.total || 0) +
                " " +
                (labels.progressOf || "") +
                " " +
                (labels.progress || "") +
                " (" +
                String(data.percent || 0) +
                "%)";
        }
    }

    /* Səhifələmə — saytın VAHİD pager-i (window.EMSPager, static/js/ems_pager.js; sahib 2026-11-29).
       «a–b» aralığı cavabdakı sətir sayından çıxarılır (son səhifədən başqa hər səhifə tam doludur). */
    function pager(host, data, labels, onGo) {
        if (!host) {
            return;
        }
        if (!data || !data.num_pages || data.num_pages <= 1 || !window.EMSPager) {
            host.innerHTML = "";
            return;
        }
        var count = (data.results || []).length;
        var first = data.page >= data.num_pages
            ? Math.max(1, data.total - count + 1)
            : (data.page - 1) * count + 1;
        window.EMSPager.render(host, {
            page: data.page,
            pages: data.num_pages,
            total: data.total,
            first: first,
            last: first + Math.max(0, count - 1),
            onPage: onGo,
        });
    }

    /** Xam bal xanası — dəyərlər OLDUĞU KİMİ (clamp/round yoxdur). */
    function rawCell(row, labels) {
        var cell = document.createElement("td");
        var list = el("ul", "lgr-raw");
        [
            [labels.entry, row.entry_score],
            [labels.exam, row.exam_score],
            [labels.resit, row.resit_score],
            [labels.final, row.final_score]
        ].forEach(function (pair) {
            if (!pair[1]) {
                return;
            }
            var item = el("li", "lgr-raw__item");
            item.appendChild(el("span", "lgr-raw__key", pair[0]));
            item.appendChild(el("b", "lgr-raw__value", pair[1]));
            list.appendChild(item);
        });
        cell.appendChild(list);
        if (row.source_reference) {
            cell.appendChild(el("span", "lgr-source", row.source_reference));
        }
        return cell;
    }

    /** İndiki sistemdəki bal — köhnə xanadakı kimi ADLANDIRILMIŞ rəqəm («İmtahan 8»). */
    function liveCell(row, labels) {
        var cell = document.createElement("td");
        if (!row.is_live) {
            cell.appendChild(el("span", "lgr-muted", labels.noLive));
            return cell;
        }
        var list = el("ul", "lgr-raw");
        var item = el("li", "lgr-raw__item");
        item.appendChild(el("span", "lgr-raw__key", labels.liveExam || labels.exam));
        item.appendChild(el("b", "lgr-raw__value lgr-live", row.live_exam_score_display || row.live_exam_score));
        list.appendChild(item);
        cell.appendChild(list);
        return cell;
    }

    /**
     * «Niyə burada» xanası — kateqoriya nişanları.
     * Status RƏNGDƏN BAŞQA MƏTNLƏ də verilir (a11y: rəng tək daşıyıcı deyil).
     */
    function reasonCell(row) {
        var cell = document.createElement("td");
        var list = el("ul", "lgr-reasons");
        (row.categories || []).forEach(function (category) {
            var item = el("li", "lgr-reason is-" + category.severity);
            item.appendChild(el("span", "lgr-reason__label", category.label));
            // Sətrin öz rəqəmləri ilə bir cümlə («Köhnə sistemdə imtahan balı 17, indiki sistemdə 8 — fərqlidir»).
            if (category.reason) {
                item.appendChild(el("span", "lgr-reason__text", category.reason));
            }
            item.title = category.hint || "";
            list.appendChild(item);
        });
        cell.appendChild(list);
        return cell;
    }

    function reviewCell(row) {
        var cell = document.createElement("td");
        var state = row.review || {};
        cell.appendChild(el("span", "lgr-status is-" + (state.status || "pending"), state.status_label || ""));
        if (state.reviewed_by) {
            cell.appendChild(el("span", "lgr-status__by", state.reviewed_by + " · " + (state.reviewed_at || "")));
        }
        if (state.note) {
            cell.appendChild(el("span", "lgr-status__note", state.note));
        }
        return cell;
    }

    /** Əməl xanası — icazə YOXDURSA düymələr ÜMUMİYYƏTLƏ qurulmur. */
    function actionCell(row, labels, canReview) {
        var cell = document.createElement("td");
        cell.className = "lgr-td--actions";
        if (!canReview) {
            return cell;
        }
        var box = el("div", "lgr-actions");
        // Səbəb qeydi düymələrin ARASINA yox, SONUNA qoyulur: aralarına düşsə
        // flex sarğısı qrupu iki yerə bölür və qonşu sətirlərlə düzülüş pozulur.
        var why = null;
        [
            ["verify", labels.verify, "lgr-btn--ok"],
            ["correct", labels.correct, "lgr-btn--warn"],
            ["dispute", labels.dispute, "lgr-btn--ghost"]
        ].forEach(function (spec) {
            if (spec[0] === "correct" && !row.can_correct) {
                // Qeydiyyata bağlanmayan faktın düzəliş hədəfi yoxdur: düyməni
                // GÖSTƏRMİRİK (səssiz 403 əvəzinə anlaşılan səbəb).
                why = el("span", "lgr-muted", labels.unlinked);
                return;
            }
            var button = el("button", "lgr-btn " + spec[2], spec[1]);
            button.type = "button";
            button.dataset.lgrAction = spec[0];
            button.dataset.lgrFact = row.id;
            box.appendChild(button);
        });
        if (why) {
            box.appendChild(why);
        }
        cell.appendChild(box);
        return cell;
    }

    function rows(body, data, labels, canReview) {
        if (!body) {
            return;
        }
        body.innerHTML = "";
        data.forEach(function (row) {
            var tr = document.createElement("tr");
            tr.className = "lgr-row is-" + row.severity;
            tr.dataset.lgrRow = row.id;

            var who = document.createElement("td");
            who.appendChild(el("span", "lgr-student", row.student));
            if (row.student_username) {
                who.appendChild(el("span", "lgr-muted", row.student_username));
            }
            if (row.source_student_ref) {
                who.appendChild(el("span", "lgr-muted", "#" + row.source_student_ref));
            }
            tr.appendChild(who);

            var where = document.createElement("td");
            where.appendChild(el("span", "lgr-subject", [row.subject_code, row.subject].filter(Boolean).join(" — ")));
            if (row.group) {
                where.appendChild(el("span", "lgr-muted", row.group));
            }
            if (row.teacher) {
                where.appendChild(el("span", "lgr-muted", row.teacher));
            }
            if (row.period) {
                where.appendChild(el("span", "lgr-muted", row.period));
            }
            tr.appendChild(where);

            tr.appendChild(rawCell(row, labels));
            tr.appendChild(liveCell(row, labels));
            tr.appendChild(reasonCell(row));
            tr.appendChild(reviewCell(row));
            tr.appendChild(actionCell(row, labels, canReview));
            body.appendChild(tr);
        });
    }

    /** `<select>`-i serverdən gələn variantlarla doldurur (ilk «Hamısı» qalır). */
    function fillSelect(node, options) {
        if (!node) {
            return;
        }
        while (node.options.length > 1) {
            node.remove(1);
        }
        (options || []).forEach(function (option) {
            var item = document.createElement("option");
            item.value = option.id;
            item.textContent = option.label;
            node.appendChild(item);
        });
        if (window.jQuery && node.classList.contains("js-bootstrap-single-select")) {
            // bootstrap-select açılışı DOM-u güzgüləyir — yenidən qurulmalıdır.
            try {
                window.jQuery(node).selectpicker("refresh");
            } catch (error) {
                /* selectpicker yüklənməyibsə native select onsuz da işləyir */
            }
        }
    }

    window.EMSLegacyReviewRender = {
        categories: categories,
        fillSelect: fillSelect,
        message: message,
        pager: pager,
        progress: progress,
        rows: rows,
        skeleton: skeleton
    };
})();
