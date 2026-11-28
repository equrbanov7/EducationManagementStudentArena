"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { captureWorkbook } = require("./tutor_workbook.cjs");
const steps = require("../scenarios/tutor-schedule-steps.json");
const expectedFrames = [...new Set(steps.flatMap((step) => [step.before, step.after]))].sort();

function completeTutorCapture(row, target) {
  return (
    row.scheduleEditable === true &&
    Array.isArray(row.scheduleFrames) &&
    expectedFrames.every(
      (name) =>
        row.scheduleFrames.includes(name) &&
        fs.existsSync(path.join(target, "schedule-detail", name + ".jpg")),
    )
  );
}

// Operate solely inside the resettable reference fixture, as the tutor.
async function captureTutorSchedule(p, panel, target, highlight) {
  const dialog = p.locator("#seditCell");

  const frames = new Set();
  const fsDir = path.join(target, "schedule-detail");
  fs.mkdirSync(fsDir, { recursive: true });
  const get = (id) => p.locator("#" + id);
  const wrap = (id) => get(id).locator("..");
  const field = (id) => wrap(id).locator("button.dropdown-toggle");
  const select = async (id, value) => {
    await get(id).selectOption(value, { force: true });
    await p.waitForTimeout(230);
  };
  async function snap(name, control) {
    await highlight(control);
    await p.waitForTimeout(140);
    await p.screenshot({
      path: path.join(fsDir, name + ".jpg"),
      type: "jpeg",
      quality: 83,
      animations: "disabled",
    });
    frames.add(name);
  }
  async function choices(id, name, search, choose) {
    await field(id).click();
    const w = wrap(id);
    if (search) {
      const inp = w.locator("input:visible");
      if (await inp.count()) await inp.fill(search);
    }
    const option = w
      .locator("button.bootstrap-single-select__option:visible")
      .filter({ hasText: choose })
      .first();
    await option.waitFor();
    await snap(name, option);
    await option.click();
    await p.waitForTimeout(280);
  }
  async function clean() {
    await dialog.locator("[data-sedit-verdict].is-clean").waitFor();
  }
  async function save(named) {
    await clean();
    const button = dialog.getByRole("button", { name: "Cədvələ yaz", exact: true });
    if (!named) await snap("save", button);
    await button.click();
    const ok = p.locator("[data-sedit-confirm-ok]:visible");
    await ok.waitFor();
    const summary = p.locator("[data-sedit-confirm-summary]:visible");
    await summary.waitFor();
    await snap(named || "confirm", ok);
    await ok.click();
    await p.waitForSelector("#seditCell:visible", { state: "hidden" });
    await p.waitForTimeout(450);
  }
  const add = (day = 1) =>
    panel.locator('[data-sedit-new][data-time-slot="08:30|10:00"][data-weekday="' + day + '"]');
  const lesson = (day = 1) =>
    panel.locator('[data-sedit-slot][data-time-slot="08:30|10:00"][data-weekday="' + day + '"]');
  const newData = async () => {
    await select("sedit-teacher", { label: "Müəllim Nümunə" });
    await get("sedit-subject")
      .locator("option")
      .filter({ hasText: "İnformasiya sistemlərinə giriş" })
      .waitFor({ state: "attached" });
    await select("sedit-subject", { label: "FAQ-NUM101 — İnformasiya sistemlərinə giriş" });
  };
  const grid = panel.locator(".sedit__owner"),
    scoped = panel.locator('[data-sedit-root][data-can-edit="1"]');
  if (
    new URL(p.url()).hostname !== "127.0.0.1" ||
    !(await scoped.count()) ||
    !(await p.getByText("faq.tutor", { exact: true }).first().isVisible()) ||
    !(await field("f-sm_group").getByText("Nümunə-26", { exact: true }).isVisible()) ||
    !(await scoped.innerText()).includes("Yalnız öz struktur bölmələriniz")
  ) {
    throw Error("Lokal sınaq bazasındakı faq.tutor hesabına Nümunə-26 qrupunu təyin edin.");
  }
  const card = lesson();
  if (await panel.locator("[data-sedit-slot]").count())
    throw Error("Çəkilişi əvvəlki sınaq bazasının yeni, boş cədvəlli nüsxəsində başladın.");
  await snap("grid", p.locator('#profileSidebar a[data-section="schedule-manage"]'));
  await snap("year", field("f-sm_year"));
  await snap("view", field("f-sm_view"));
  await choices("f-sm_group", "group-menu", "Nüm", "Nümunə-26");
  await snap("group-result", grid);
  await snap("add-cell", add());
  await add().click();
  await dialog.waitFor();
  await snap("opened", field("sedit-teacher"));
  await choices("sedit-teacher", "teacher-menu", "Müəllim", "Müəllim Nümunə");
  await snap("teacher", field("sedit-teacher"));
  await choices("sedit-subject", "subject-menu", "İnformasiya", "İnformasiya sistemlərinə giriş");
  await snap("subject", field("sedit-subject"));
  await snap("slot-teacher", field("sedit-slot-teacher"));
  await choices("sedit-kind", "kind", null, "Seminar");
  await choices("sedit-week-type", "week", null, "Hər həftə");
  await snap("time", field("sedit-time"));
  const room = get("sedit-room");
  await room.fill("201");
  await room.dispatchEvent("change");
  await snap("room", room);
  await clean();
  await snap("check", dialog.locator("[data-sedit-verdict].is-clean"));
  await save();
  await card.waitFor();
  if ((await card.getAttribute("data-room")) !== "201") throw Error("Room 201 not persisted");
  await snap("result", card);
  await card.click();
  await dialog.waitFor();
  await snap("card", field("sedit-subject"));
  await room.fill("202");
  await room.dispatchEvent("change");
  await snap("edit-room", room);
  await save("edit-confirm");
  await p.waitForSelector('[data-sedit-slot][data-room="202"]');
  await snap("move-start", card);
  await card.focus();
  await p.keyboard.press("m");
  await p.keyboard.press("ArrowRight");
  const picked = p.locator('.is-pick-target[data-weekday="2"]');
  await picked.waitFor();
  await snap("move-pick", picked);
  await p.keyboard.press("Enter");
  const move = p.locator("#seditMove");
  await move.locator("[data-sedit-move-verdict].is-clean").waitFor();
  await snap("move-confirm", move.locator("[data-sedit-move-confirm]"));
  await move.locator("[data-sedit-move-confirm]").click();
  await lesson(2).waitFor();
  await snap("moved", lesson(2));
  await add(1).click();
  await dialog.waitFor();
  await newData();
  await select("sedit-weekday", "2");
  const clash = dialog.locator("[data-sedit-verdict].is-clash");
  await clash.waitFor();
  const conflicts = dialog.locator("[data-sedit-conflicts]:visible");
  await conflicts.waitFor();
  await snap("conflict", clash);
  await snap("conflict-msg", conflicts);
  await select("sedit-weekday", "3");
  await select("sedit-time", "10:10|11:40");
  await snap("recover-time", field("sedit-time"));
  await clean();
  await snap("recover", dialog.locator("[data-sedit-verdict].is-clean"));
  await dialog.getByRole("button", { name: "Ləğv et", exact: true }).click();
  const exportButton = panel.locator("a").filter({ hasText: "Qrupun cədvəlini yüklə" });
  await snap("export", exportButton);
  const [file] = await Promise.all([p.waitForEvent("download"), exportButton.click()]);
  const downloaded = await file.path();
  if (
    !file.suggestedFilename().endsWith(".xlsx") ||
    !downloaded ||
    fs.readFileSync(downloaded).subarray(0, 2).toString() !== "PK"
  )
    throw Error("Missing Excel workbook");
  await captureWorkbook(downloaded, path.join(fsDir, "workbook.jpg"), p);
  frames.add("workbook");
  return [...frames].sort();
}
module.exports = { captureTutorSchedule, completeTutorCapture };
