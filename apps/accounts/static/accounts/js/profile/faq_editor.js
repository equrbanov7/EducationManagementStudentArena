/* Video dərsi redaktoru: «Bütün rollar» ilə ayrı-ayrı rollar bir-birini istisna edir; başlıqda seçilmiş rol sayı. */
window.EMSReady(function () {
    const form = document.querySelector(".faq-editor__form");
    if (!form || form.dataset.faqEditorReady === "1") return;
    form.dataset.faqEditorReady = "1";
    const everyone = form.elements.all_roles;
    const roles = () => form.querySelectorAll('input[name="audience"]');
    const counter = form.querySelector("[data-roles-count]");

    function renderCount() {
        if (!counter) return;
        const picked = [...roles()].filter(role => role.checked).length;
        if (everyone && everyone.checked) counter.textContent = counter.dataset.all || "";
        else counter.textContent = (counter.dataset.format || "{count}").replace("{count}", picked);
        counter.classList.toggle("is-empty", !picked && !(everyone && everyone.checked));
    }

    // Fayl seçici: seçilmiş faylın adını göstər (brauzerin öz mətni gizlidir).
    form.querySelectorAll("[data-faq-file]").forEach(box => {
        const label = box.querySelector("[data-file-name]");
        if (label) label.dataset.empty = label.textContent;
    });

    form.addEventListener("change", ({target}) => {
        if (target.type === "file") {
            const box = target.closest("[data-faq-file]");
            const label = box && box.querySelector("[data-file-name]");
            const file = target.files && target.files[0];
            if (label) label.textContent = file ? file.name : label.dataset.empty;
            if (box) box.classList.toggle("has-file", Boolean(file));
            return;
        }
        if (target.checked && target.name === "audience" && everyone) everyone.checked = false;
        if (target.checked && target === everyone) roles().forEach(role => { role.checked = false; });
        renderCount();
    });
    renderCount();
});
