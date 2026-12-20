/* «Test + Yazılı»: «Onlardan yazılı sual sayı» sahəsi ADİ müəllimə də görünməlidir (QA 2026-12-20).
   Adi müəllimdə kateqoriya `<select>` yox, gizli inputdur — əvvəl skript orada dayanırdı və sahə gizli qalırdı.
   Göndərilən toggles.js OLDUĞU KİMİ icra olunur. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const TOGGLES = fs.readFileSync(
    path.resolve(__dirname, "../../apps/exams/static/exams/js/exam_create_edit_modal/toggles.js"),
    "utf8"
);

const CATEGORY = {
    "ordinary teacher (hidden input)": '<input type="hidden" name="exam_type_extended" value="quiz">',
    "exam centre (select)":
        '<select name="exam_type_extended"><option value="quiz">q</option><option value="final">f</option></select>',
};

for (const [who, category] of Object.entries(CATEGORY)) {
    test(`written question count follows the exam type — ${who}`, () => {
        const dom = new JSDOM(
            `<!doctype html><html><body><form>
               <select name="exam_type"><option value="test">t</option><option value="mixed">m</option></select>
               ${category}
               <input type="number" name="random_question_count" value="20">
               <div data-mixed-count-group hidden>
                 <input type="number" name="written_question_count" value="5">
                 <small data-mixed-split hidden data-template="{test} test + {written} yazılı sual"></small>
               </div>
             </form></body></html>`,
            { runScripts: "outside-only", url: "http://localhost/" }
        );
        const { window } = dom;
        window.eval(TOGGLES);
        const form = window.document.querySelector("form");
        const group = form.querySelector("[data-mixed-count-group]");
        const type = form.querySelector('[name="exam_type"]');
        const pick = (value) => {
            type.value = value;
            type.dispatchEvent(new window.Event("change", { bubbles: true }));
        };

        window.EMSExamCreateEditModal.toggles.initCategoryVisibility(form);
        assert.equal(group.hidden, true);
        pick("mixed");
        assert.equal(group.hidden, false);
        assert.equal(group.querySelector("[data-mixed-split]").textContent, "15 test + 5 yazılı sual");
        pick("test");
        assert.equal(group.hidden, true);
        window.close();
    });
}
