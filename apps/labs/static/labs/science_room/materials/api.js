// «Materiallar» API-si: bir ünvan, JSON və fayl göndərmə. Qaydalar serverdədir (apps/labs/exhibition/materials.py).
import {shrink} from "../shared/image.js";

export const FILE_TYPES = [".pdf", ".docx", ".pptx", ".xlsx"];
export const ACCEPT = ["image/jpeg", "image/png", "image/webp", ...FILE_TYPES].join(",");
export const FILE_MAX = 25 * 1024 * 1024;
export const kindOf = name => (/\.(jpe?g|png|webp)$/i.test(name) ? "image" : FILE_TYPES.some(ext => name.toLowerCase().endsWith(ext)) ? "file" : "");
export const sizeText = bytes => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
/** Fayl adından oxunan ad; kamera adı («IMG_2041») boş qalır. */
export const nameOf = file => { const text = file.replace(/\.\w+$/, "").replace(/[_-]+/g, " ").trim(); return /^(whatsapp image.*|(img|dsc|image|photo|screenshot|ekran)?[\s\d.:()]*)$/i.test(text) ? "" : text.slice(0, 120); };

export function createApi({base, csrf, readOnly}) {
    async function call(path = "", options = {}) {
        const headers = {"X-Requested-With": "XMLHttpRequest", Accept: "application/json", ...options.headers};
        if (options.method === "POST") headers["X-CSRFToken"] = csrf();
        let res;
        try { res = await fetch(base + path, {credentials: "same-origin", ...options, headers}); } catch { throw new Error("İnternet bağlantısı yoxdur. Yenidən cəhd edin."); }
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload) throw new Error(payload?.message || "Alınmadı. Yenidən cəhd edin.");
        return payload;
    }
    const post = (path, data = {}) => call(path, {method: "POST", body: JSON.stringify(data), headers: {"Content-Type": "application/json"}});
    return {
        readOnly,
        summary: () => call(),
        place: place => call(`?place=${encodeURIComponent(place)}`),
        hall: key => call(`?hall=${encodeURIComponent(key)}`),
        queue: () => call("?view=queue"),
        mine: () => call("?view=mine"),
        /** Şəkil də dəyişirsə, fayl göndərilir (boş sahələr də getməlidir: onlar silinmiş mətndir). */
        async update(id, data, file) {
            if (!file) return post(`${id}/`, data);
            const form = new FormData(), ready = (await shrink(file)).file;
            Object.entries(data).forEach(([key, value]) => form.append(key, value)); form.append("file", ready, ready.name);
            return call(`${id}/`, {method: "POST", body: form});
        },
        review: (id, status, note) => post(`${id}/review/`, {status, note}),
        remove: id => post(`${id}/delete/`),
        fileUrl: (id, thumb, version) => { const query = [thumb && "size=thumb", version && `v=${version}`].filter(Boolean).join("&"); return `${base}${id}/file/${query && `?${query}`}`; },
        async add(data, file) {
            const form = new FormData();
            Object.entries(data).forEach(([key, value]) => { if (value !== undefined && value !== "") form.append(key, value); });
            if (file) { const ready = data.kind === "image" ? (await shrink(file)).file : file; form.append("file", ready, ready.name); }
            return (await call("", {method: "POST", body: form})).material;
        },
    };
}
