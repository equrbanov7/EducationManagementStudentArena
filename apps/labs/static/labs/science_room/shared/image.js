// Şəkil yükləmədən əvvəl: format və ölçü yoxlanır, böyük foto kiçildilir (sərgi əsərləri və materiallar).
const MAX_SIDE = 2400, KEEP_BYTES = 3.5 * 1024 * 1024;
/** Böyük foto brauzerdə kiçildilir: yükləmə tez gedir, 8 MB həddinə dəymir. */
export async function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Şəkil JPG, PNG və ya WEBP formatında olmalıdır.");
    let bitmap;
    try { bitmap = await createImageBitmap(file, {imageOrientation: "from-image"}); } catch { throw new Error("Fayl şəkil kimi oxunmadı."); }
    const {width, height} = bitmap, k = Math.min(1, MAX_SIDE / Math.max(width, height));
    if (Math.min(width, height) < 200) { bitmap.close(); throw new Error("Şəkil çox kiçikdir: hər tərəfi ən azı 200 piksel olmalıdır."); }
    if (k === 1 && file.size <= KEEP_BYTES) { bitmap.close(); return {file, width, height}; }
    const c = document.createElement("canvas"); c.width = Math.round(width * k); c.height = Math.round(height * k);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bitmap, 0, 0, c.width, c.height); bitmap.close();
    const blob = await new Promise(done => c.toBlob(done, "image/jpeg", 0.92));
    return {file: new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", {type: "image/jpeg"}), width: c.width, height: c.height};
}
