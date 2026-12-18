/*
 * exam_center_stats_boot.js
 * Source: apps/accounts/templates/accounts/profile/sections/_exam_center_stats.html
 * Exam-center statistics table: filters, searchable pickers, sort, pagination,
 * Excel export. All URLs are read from data-* on the .ecs root; the translated
 * UI strings (the old inline `T` object) are bridged via the
 * #ecs-boot-i18n JSON block kept in the template. Logic moved verbatim.
 * Self-executes on load; the section loader re-runs it verbatim on each swap.
 *
 * 2026-12-18: (1) ilk yükləmə filters cavabından SONRA — tədris ili + semestr
 * `filters.current`-ə qoyulur («Sıfırla» da cari dövrə qaytarır); (2) «Nəticə
 * analitikası» filtrləri: bal aralığı (`range_min`/`range_max`) + şkala (`scale`) —
 * yalnız midterm, hərflər (`letters`, CSV) — yalnız final; hamısı `params()`-dədir,
 * yəni cədvəl / ixrac / qrafiklər / nəticə paneli eyni sorğunu görür. Son sorğu
 * `.ecs[data-ecs-query]`-də də saxlanılır (hadisəni qaçıran gec skriptlər üçün).
 */
(function boot() {
  // Axtarışlı seçici komponenti (searchable_select.js) hələ yüklənməyibsə
  // (skript sırası) — ecsInit qoymadan gözlə, sonra başlat. Beləcə cədvəl heç
  // vaxt "Yüklənir…"-də ilişib qalmır.
  if (!window.EMSSearchableSelect) { setTimeout(boot, 30); return; }
  var root = document.querySelector(".ecs");
  if (!root || root.dataset.ecsInit === "1") { return; }
  root.dataset.ecsInit = "1";
  var U = { data:root.dataset.dataUrl, filters:root.dataset.filtersUrl, export:root.dataset.exportUrl,
            subject:root.dataset.subjectUrl, group:root.dataset.groupUrl,
            faculty:root.dataset.facultyUrl, department:root.dataset.departmentUrl, teacher:root.dataset.teacherUrl,
            view:root.dataset.viewUrlTemplate };
  var q = root.querySelector(".js-ecs-q"),
      typeSel = root.querySelector(".js-ecs-type"), yearSel = root.querySelector(".js-ecs-year"),
      formatSel = root.querySelector(".js-ecs-format"), statusSel = root.querySelector(".js-ecs-status"),
      semesterSel = root.querySelector(".js-ecs-semester"),
      cards = root.querySelector(".js-ecs-cards"), rows = root.querySelector(".js-ecs-rows"),
      pager = root.querySelector(".js-ecs-pager"), thead = root.querySelector(".js-ecs-thead");
  // 2026-12-18: nəticə analitikası filtrləri (tipə görə görünür).
  var rangeField = root.querySelector(".js-ecs-range-field"),
      rangeMin = root.querySelector(".js-ecs-range-min"), rangeMax = root.querySelector(".js-ecs-range-max"),
      scaleField = root.querySelector(".js-ecs-scale-field"), scaleBox = root.querySelector(".js-ecs-scale"),
      lettersField = root.querySelector(".js-ecs-letters-field"), lettersBox = root.querySelector(".js-ecs-letters");
  var current = { year: "", semester: "" };
  var T = (function () {
    var el = document.getElementById("ecs-boot-i18n");
    if (!el) { return {}; }
    try { return JSON.parse(el.textContent) || {}; } catch (e) { return {}; }
  })();
  var page = 1, sort = "-date";
  function esc(s){ var d=document.createElement("div"); d.textContent=(s==null?"":s); return d.innerHTML.replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function viewUrl(slug, id){ return U.view ? U.view.replace("__SLUG__", encodeURIComponent(slug)).replace("/attempt/0/", "/attempt/"+id+"/") : ""; }

  // Axtarışlı seçicilər — paylaşılan komponent (debounce + lazy infinite-scroll
  // + kaskad + kəsilmə-önləyən yerləşdirmə). Fənn/qrup çoxseçimli (chips),
  // fakültə/kafedra/müəllim təkseçimli.
  var SS = window.EMSSearchableSelect;
  var subjectMS = SS.create(root.querySelector(".js-ecs-subject"), { url:U.subject, multi:true, onChange:reload });
  var groupMS   = SS.create(root.querySelector(".js-ecs-group"),   { url:U.group,   multi:true, onChange:reload });
  var facultyPick = SS.create(root.querySelector(".js-ecs-faculty"), { url:U.faculty, onChange:reload });
  var deptPick    = SS.create(root.querySelector(".js-ecs-department"), {
    url:U.department, dependParam:"faculty",
    getDependValue:function(){ return facultyPick.value(); }, onChange:reload });
  var teacherPick = SS.create(root.querySelector(".js-ecs-teacher"), { url:U.teacher, onChange:reload });
  // Fakültə → kafedra kaskadı: fakültə dəyişəndə kafedra seçimi sıfırlanır
  // (növbəti sorğu yeni fakültəyə görə daralacaq).
  facultyPick.on("change", function(){ deptPick.reset(); });

  function params(extra){
    var p = new URLSearchParams();
    if (q.value.trim()) p.set("q", q.value.trim());
    if (subjectMS.ids().length) p.set("subjects", subjectMS.ids().join(","));
    if (groupMS.ids().length) p.set("groups", groupMS.ids().join(","));
    if (facultyPick.value()) p.set("faculties", facultyPick.value());
    if (deptPick.value()) p.set("departments", deptPick.value());
    if (teacherPick.value()) p.set("teachers", teacherPick.value());
    if (typeSel.value) p.set("type", typeSel.value);
    if (formatSel && formatSel.value) p.set("format", formatSel.value);
    if (statusSel && statusSel.value) p.set("status", statusSel.value);
    if (semesterSel && semesterSel.value) p.set("semester", semesterSel.value);
    if (yearSel.value) p.set("year", yearSel.value);
    if (typeSel.value === "midterm") {
      var lo = numVal(rangeMin), hi = numVal(rangeMax);
      if (lo !== "") p.set("range_min", lo);
      if (hi !== "") p.set("range_max", hi);
      if (scaleBox && scaleBox.dataset.value) p.set("scale", scaleBox.dataset.value);
    }
    if (typeSel.value === "final") {
      var picked = pickedLetters();
      if (picked.length) p.set("letters", picked.join(","));
    }
    if (sort) p.set("sort", sort);
    if (extra) Object.keys(extra).forEach(function(k){ p.set(k, extra[k]); });
    return p;
  }
  function numVal(input){
    if (!input) return "";
    var raw = String(input.value || "").trim().replace(",", ".");
    if (raw === "" || !isFinite(Number(raw)) || Number(raw) < 0) return "";
    return String(Number(raw));
  }
  function pickedLetters(){
    if (!lettersBox) return [];
    return Array.prototype.map.call(lettersBox.querySelectorAll('[data-ecs-letter][aria-pressed="true"]'),
      function(b){ return b.getAttribute("data-ecs-letter"); });
  }
  function clearScale(){
    if (!scaleBox) return;
    scaleBox.dataset.value = "";
    scaleBox.querySelectorAll("[data-ecs-scale]").forEach(function(b){ b.setAttribute("aria-pressed", "false"); });
  }
  function clearRange(){ if (rangeMin) rangeMin.value = ""; if (rangeMax) rangeMax.value = ""; clearScale(); }
  function clearLetters(){
    if (!lettersBox) return;
    lettersBox.querySelectorAll("[data-ecs-letter]").forEach(function(b){ b.setAttribute("aria-pressed", "false"); });
  }
  // Tip dəyişəndə: aralıq yalnız midterm, hərflər yalnız final; gizlənən sahə təmizlənir.
  function syncTypeFields(){
    var t = typeSel.value;
    if (rangeField) rangeField.classList.toggle("is-hidden", t !== "midterm");
    if (lettersField) lettersField.classList.toggle("is-hidden", t !== "final");
    if (t !== "midterm") { clearRange(); if (scaleField) scaleField.classList.add("is-hidden"); }
    if (t !== "final") clearLetters();
  }
  function card(n, l){ return '<div class="ecs-card"><div class="ecs-card__n">'+n+'</div><div class="ecs-card__l">'+esc(l)+'</div></div>'; }
  function renderCards(s){
    cards.innerHTML = card(s.total, T.total) + card(s.students, T.students) + card(s.exams, T.exams) +
      (s.by_type||[]).map(function(x){ return card(x.n, (x["exam__exam_type_extended"]||"—")); }).join("");
  }
  function renderArrows(){
    thead.querySelectorAll("th.is-sortable").forEach(function(th){
      var key = th.getAttribute("data-sort"); var a = th.querySelector(".ecs-arrow");
      var active = (sort===key || sort==="-"+key);
      th.classList.toggle("is-active", active);
      a.className = "fas ecs-arrow " + (sort===key ? "fa-sort-up" : (sort==="-"+key ? "fa-sort-down" : "fa-sort"));
    });
  }
  function renderRows(data){
    var list = data.results||[];
    if (!list.length){
      // 2026-12-18: kağız forması seçilib, onlayn cəhd yoxdur → nəticə analitikasına yönləndir.
      var paperFmt = formatSel && formatSel.value && formatSel.value !== "test";
      var emptyText = (paperFmt && T.online_empty_paper) ? T.online_empty_paper : T.none;
      rows.innerHTML = '<tr><td colspan="13"><div class="ecs-state"><i class="fas fa-folder-open"></i>'+esc(emptyText)+'</div></td></tr>'; pager.innerHTML="";
      return;
    }
    function clip(v){ v = v || "—"; return '<td class="ecs-clip" title="'+esc(v)+'">'+esc(v)+'</td>'; }
    rows.innerHTML = list.map(function(r){
      var vu = viewUrl(r.exam_slug, r.attempt_id);
      var view = vu ? '<a class="ecs-view" href="'+vu+'" target="_blank" rel="noopener"><i class="fas fa-eye"></i> '+T.view+'</a>' : '—';
      // İmtahandan uzaqlaşdırılmış tələbə — qırmızı sətir + status + səbəb.
      var statusCell = r.removed
        ? '<td class="ecs-status-removed"><b>'+esc(T.removed)+'</b>'+
            (r.removal_reason ? '<div class="ecs-removed-reason" title="'+esc(r.removal_reason)+'">'+esc(r.removal_reason)+'</div>' : '')+'</td>'
        : '<td>'+esc(r.status)+'</td>';
      return '<tr'+(r.removed?' class="ecs-row--removed"':'')+'><td><b>'+esc(r.student)+'</b><br><span class="ecs-uname">@'+esc(r.username)+'</span></td>'+
        clip(r.group)+clip(r.kafedra)+clip(r.faculty)+clip(r.teacher)+clip(r.exam)+clip(r.subject)+
        '<td>'+esc(r.type||"—")+'</td><td>'+esc(r.score||"—")+'</td><td class="ecs-pct">'+esc(r.percentage||"—")+'</td>'+
        statusCell+'<td>'+esc(r.date)+'</td><td>'+view+'</td></tr>';
    }).join("");
    // Saytın vahid pager-i (EMSPager, static/js/ems_pager.js) — dinləyici konteynerə bir dəfə bağlanır.
    var pg = data.pagination;
    window.EMSPager.render(pager, { page:pg.page, pages:pg.num_pages, total:pg.count, first:pg.start, last:pg.end,
      onPage:function(n){ page=n; load(); } });
  }
  function skeletonRows(){
    var tr=""; for(var i=0;i<8;i++){ tr+='<tr>'; for(var c=0;c<13;c++){ tr+='<td><div class="ecs-skel"></div></td>'; } tr+='</tr>'; }
    rows.innerHTML=tr;
  }
  var loadSeq = 0; // köhnə (yavaş) cavab yeni nəticənin üstünə yazılmır
  function load(opts){
    var mine = (loadSeq += 1), SI = window.EMSSearchInput;
    // Yazdıqca axtarış (2026-10-14): skelet yox — köhnə sətirlər sakitcə solur + «Axtarılır…».
    var quiet = !!(opts && opts.quiet && rows.children.length);
    rows.classList.toggle("ems-search-pending", quiet); SI.busy(q, quiet);
    if (!quiet) { skeletonRows(); }
    renderArrows();
    // Qrafik modulu (exam_center_stats_charts.js) cari filtrlərlə sinxronlaşır.
    var query = params().toString();
    root.dataset.ecsQuery = query;
    try { document.dispatchEvent(new CustomEvent("ecs:filters", { detail: { query: query } })); } catch (e) {}
    fetch(U.data + "?" + params({page:page}).toString(), {headers:{"X-Requested-With":"XMLHttpRequest"}})
      .then(function(r){ return r.ok?r.json():null; })
      .then(function(d){
        if (mine !== loadSeq) return;
        rows.classList.remove("ems-search-pending"); SI.busy(q, false);
        if(!d) return; renderCards(d.summary); renderRows(d);
      });
  }
  function reload(opts){ page = 1; load(opts && opts.quiet ? opts : null); }

  thead.querySelectorAll("th.is-sortable").forEach(function(th){
    th.addEventListener("click", function(){
      var key = th.getAttribute("data-sort");
      sort = (sort === key) ? ("-"+key) : key;   // ilk klik ▲ (asc), ikinci ▼ (desc)
      reload();
    });
  });
  // 2026-10-14: vahid EMSSearchInput (1500 ms, ≥ 2 simvol, Enter dərhal, IME).
  window.EMSSearchInput.bind(q, { onSearch: function(){ reload({ quiet: true }); } });
  typeSel.addEventListener("change", function(){ syncTypeFields(); reload(); });
  // Dövr dəyişəndə şkala dəstəsi də dəyişir (köhnə 0–10 / yeni 0–30) → seçim sıfırlanır.
  [yearSel, semesterSel].forEach(function(s){
    if (s) { s.addEventListener("change", function(){ clearScale(); reload(); }); }
  });
  [formatSel, statusSel].forEach(function(s){
    if (s) { s.addEventListener("change", reload); }
  });
  // Bal aralığı — 600 ms debounce; çiplər (şkala / hərf) — dərhal.
  var rangeTimer = null;
  [rangeMin, rangeMax].forEach(function(inp){
    if (!inp) return;
    inp.addEventListener("input", function(){
      clearTimeout(rangeTimer);
      rangeTimer = setTimeout(function(){ if (root.isConnected) reload(); }, 600);
    });
  });
  if (scaleBox) {
    scaleBox.addEventListener("click", function(e){
      var btn = e.target.closest("[data-ecs-scale]");
      if (!btn) return;
      scaleBox.dataset.value = btn.getAttribute("data-ecs-scale") || "";
      scaleBox.querySelectorAll("[data-ecs-scale]").forEach(function(b){ b.setAttribute("aria-pressed", b === btn ? "true" : "false"); });
      reload();
    });
  }
  if (lettersBox) {
    // Nəticə panelindəki hərf qrafiki də bu düymələri `.click()` edir — vəziyyət birdir.
    lettersBox.addEventListener("click", function(e){
      var btn = e.target.closest("[data-ecs-letter]");
      if (!btn) return;
      btn.setAttribute("aria-pressed", btn.getAttribute("aria-pressed") === "true" ? "false" : "true");
      reload();
    });
  }
  function setSelect(sel, value){
    if (!sel) return;
    value = value == null ? "" : String(value);
    if (value && !Array.prototype.some.call(sel.options, function(o){ return o.value === value; })) {
      // Cari il hələ cəhd siyahısında yoxdursa (məs. yalnız kağız nəticələr) — əlavə et.
      var y = Number(value), o = document.createElement("option");
      o.value = value; o.textContent = (sel === yearSel && isFinite(y)) ? (y + "/" + (y + 1)) : value;
      sel.insertBefore(o, sel.options[1] || null);
    }
    sel.value = value;
    if (typeof sel._refreshBootstrapSelect === "function") { sel._refreshBootstrapSelect(); }
  }
  // «Excel yüklə» və «Sıfırla» başlıq əməlləridir (ems_ui content header) —
  // .ecs kökünün DIŞINDA render olunurlar, ona görə document üzərindən tapılır.
  var scope = root.closest("[data-profile-section-panel]") || document;
  var exportBtn = scope.querySelector(".js-ecs-export");
  if (exportBtn) {
    exportBtn.addEventListener("click", function(e){ e.preventDefault(); window.location.href = U.export + "?" + params().toString(); });
  }
  var resetBtn = scope.querySelector(".js-ecs-reset");
  if (resetBtn) {
    resetBtn.addEventListener("click", function(){
      q.value = ""; window.EMSSearchInput.sync(q, "");
      subjectMS.clear(); groupMS.clear();
      facultyPick.reset(); deptPick.reset(); teacherPick.reset();
      [typeSel, formatSel, statusSel].forEach(function(s){
        if (!s) { return; }
        s.value = "";
        if (typeof s._refreshBootstrapSelect === "function") { s._refreshBootstrapSelect(); }
      });
      // 2026-12-18: il / semestr «Hamısı»-na yox, CARİ dövrə qayıdır.
      setSelect(yearSel, current.year); setSelect(semesterSel, current.semester);
      clearRange(); clearLetters(); syncTypeFields();
      sort = "-date";
      reload();
    });
  }

  // Fakültə/kafedra/müəllim artıq lazy axtarışlı seçicilərdir → filters yalnız
  // sabit qısa siyahıları (il, tip) doldurur.
  // 2026-12-18: ilk yükləmə filters cavabından SONRA (cari il/semestr seçilsin);
  // filters alınmasa da cədvəl yüklənir.
  var firstLoaded = false;
  function firstLoad(){ if (firstLoaded || !root.isConnected) return; firstLoaded = true; load(); }
  syncTypeFields();
  fetch(U.filters, {headers:{"X-Requested-With":"XMLHttpRequest"}})
    .then(function(r){ return r.ok?r.json():null; })
    .then(function(d){ if(!d) return;
      (d.academic_years||[]).forEach(function(y){ var o=document.createElement("option"); o.value=y.value; o.textContent=y.label; yearSel.appendChild(o); });
      (d.types||[]).forEach(function(t){ var o=document.createElement("option"); o.value=t.value; o.textContent=t.label; typeSel.appendChild(o); });
      // Apellyasiya statistikası ilə paritet: forma / status / semestr.
      function fill(sel, list){ (list||[]).forEach(function(i){ var o=document.createElement("option"); o.value=i.value; o.textContent=i.label; sel.appendChild(o); }); }
      if (formatSel) { fill(formatSel, d.formats); }
      if (statusSel) { fill(statusSel, d.statuses); }
      if (semesterSel) { fill(semesterSel, d.semesters); }
      // Bootstrap select-lər dinamik option-lardan sonra yenilənməlidir.
      [typeSel, yearSel, formatSel, statusSel, semesterSel].forEach(function(s){
        if (s && typeof s._refreshBootstrapSelect === "function") { s._refreshBootstrapSelect(); }
      });
      // Defolt: bu günə düşən dövr (tədris ili + semestr).
      var cur = d.current || {};
      current = { year: cur.year ? String(cur.year) : "", semester: cur.semester ? String(cur.semester) : "" };
      if (current.year) setSelect(yearSel, current.year);
      if (current.semester) setSelect(semesterSel, current.semester);
    })
    .catch(function(){ /* fail-soft: defoltsuz yüklə */ })
    .then(firstLoad);
})();
