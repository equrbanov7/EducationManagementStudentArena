// İT laboratoriyası — «Geri al / Təkrar et». Hər istifadəçi əməliyyatından ƏVVƏLKİ dünya JSON kimi yadda saxlanır (saxlama ilə eyni paket).
// Özbaşına baş verən dəyişikliklər (açılma, DHCP icarəsi, temperatur) ayrıca addım yaratmır, yalnız «indiki vəziyyət»i təzələyir.
const USER_KINDS = new Set(["device-add", "device-remove", "link-add", "link-remove", "mount", "unmount", "move", "layout", "sfp", "disk", "psu", "blank", "label",
    "link-label", "cable-replace", "cable-len", "rename", "cfg", "feed", "power-button", "host-ip", "vswitch", "vm-add", "pbx", "rack"]);
const MAX_STEPS = 30, MAX_BYTES = 6 * 1024 * 1024, MERGE_MS = 350, SETTLE_MS = 700;

export function createHistory(lab, {onRestore, onChange, now = () => performance.now()} = {}) {
    let undo = [], redo = [], timer = 0, lastUser = -1e9, busy = false;
    const pack = () => JSON.stringify(lab.save());
    let current = pack();

    function settle() { clearTimeout(timer); timer = 0; current = pack(); }
    function trim(stack) {
        let bytes = stack.reduce((sum, text) => sum + text.length, 0);
        while (stack.length > MAX_STEPS || (bytes > MAX_BYTES && stack.length > 1)) bytes -= stack.shift().length;
    }
    const off = lab.on("change", ({kind}) => {
        if (busy) return;
        if (kind === "load" || kind === "build") { settle(); return; }
        if (USER_KINDS.has(kind)) {
            // bir hərəkətin doğurduğu ardıcıl dəyişikliklər (cihazı silmək → kabelləri də silmək) bir addımdır
            if (now() - lastUser > MERGE_MS) { undo.push(current); trim(undo); redo = []; onChange?.(); }
            lastUser = now();
        }
        clearTimeout(timer);
        timer = setTimeout(settle, SETTLE_MS);
    });

    function go(from, to) {
        if (!from.length) return false;
        const world = JSON.parse(from[from.length - 1]);
        const {clock, log} = lab.world;
        busy = true;
        try {
            const here = pack();
            if (!lab.load({...world, clock, log})) return false;
            from.pop();
            to.push(here);
            trim(to);
            lab.physical?.recompute?.();
        } finally { busy = false; }
        settle();
        lastUser = -1e9;
        onRestore?.();
        onChange?.();
        return true;
    }
    return {
        undo: () => go(undo, redo), redo: () => go(redo, undo),
        canUndo: () => undo.length > 0, canRedo: () => redo.length > 0,
        dispose() { off(); clearTimeout(timer); undo = redo = []; },
    };
}
