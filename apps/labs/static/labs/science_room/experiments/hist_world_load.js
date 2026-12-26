// Dünya tarixi · məlumatın yüklənməsi. hist_world_data.json eyni qovluqdakı statik fayldır (öz serverimiz, kənar şəbəkə yoxdur).
// Ünvan kartın data-data atributundan götürülür ki, serverdə fayl adına əlavə olunan versiya nişanı da nəzərə alınsın.
let cache = null;
export function loadWorld() {
    const url = document.querySelector('[data-experiment="hist_world"] [data-data]')?.dataset.data || new URL("./hist_world_data.json", import.meta.url).href;
    cache ??= fetch(url, {credentials: "same-origin"}).then(res => { if (!res.ok) throw new Error(`hist_world_data.json: ${res.status}`); return res.json(); }).catch(err => { cache = null; throw err; });
    return cache;
}
