// Riyaziyyat · Funksiya qrafikləri — hazır nümunələr, tapşırıqlar, nöqtə növləri, klaviatura düymələri.
const TAU = 2 * Math.PI;

export const MAX_FNS = 5;
export const START = {fns: ["a·sin(b·x + c)"], scope: {a: 2, b: 1, c: 0}};

/** win: [xmin, xmax, ymin, ymax] (verilməyibsə — standart pəncərə); equal: bərabər miqyas. */
export const PRESETS = [
    {value: "line", label: "Düz xətt", fns: ["k·x + b"], scope: {k: 1, b: 2}},
    {value: "parabola", label: "Parabola", fns: ["a·x² + b·x + c"], scope: {a: 1, b: 0, c: -4}},
    {value: "cubic", label: "Kub", fns: ["x³ − 3x"], win: [-5, 5, -2.95, 2.95]},
    {value: "hyperbola", label: "Hiperbola", fns: ["k/x"], scope: {k: 1}},
    {value: "abs", label: "Modul", fns: ["|x − a| + b"], scope: {a: 1, b: -2}},
    {value: "sqrt", label: "Kök", fns: ["√x", "x²"], win: [-2, 6, -1, 3.72], ride: {x0: 4, v0: 0}},
    {value: "sine", label: "Sinus dalğası", fns: ["a·sin(b·x + c)"], scope: {a: 2, b: 1, c: 0}, win: [-TAU - 0.7, TAU + 0.7, -4.12, 4.12]},
    {value: "tan", label: "Tangens", fns: ["tg x"], win: [-TAU, TAU, -3.71, 3.71]},
    {value: "exp", label: "Üstlü", fns: ["a^x"], scope: {a: 2}, win: [-5, 5, -1, 4.9]},
    {value: "packet", label: "Dalğa paketi", fns: ["sin(5x)·e^(−x²/8)"], win: [-8, 8, -1.5, 1.5], equal: false},
    {value: "pair", label: "İki qrafik", fns: ["x² − 3", "0,5x + 1"]},
    {value: "coaster", label: "Dağ yolu", fns: ["cos(2x) + x²/8"], win: [-8, 8, -1.6, 7.85], ride: {x0: -6.2, v0: 0}},
];

export const KIND = {
    zero: "Sıfır", yint: "Oy ilə kəsişmə", max: "Maksimum", min: "Minimum", isect: "Kəsişmə",
    point: "Nöqtə", slope: "Toxunan (meyl)", area: "İnteqral",
};

export const TASKS = [
    {id: "own", text: "Öz funksiyanızı yazıb «Qur» basın (məsələn: x² − 4)"},
    {id: "zeros", text: "Parabolanın iki sıfırını tapın və hər ikisini jurnala yazın"},
    {id: "touch", text: "Parametr sürgüsü ilə parabolanı elə dəyişin ki, Ox oxuna toxunsun (bir kök)"},
    {id: "intersect", text: "İki qrafik qurub kəsişmə nöqtəsini jurnala yazın"},
    {id: "slope", text: "Toxunanı açın, iz nöqtəsində meyli (törəməni) ölçüb jurnala yazın"},
    {id: "conclude", text: "Ən azı 3 fərqli funksiyadan cəmi 5 nöqtə toplayın və nəticəni qeydlərdə izah edin"},
];

export const KEYS = [
    "x²", "x³", "^", "√", {label: "|x|", insert: "|x|"}, "π", "sin(", "cos(", "tg(", "ln(",
    {label: "eˣ", insert: "e^"}, "(", ")", {label: "a·", insert: "a·"},
];
