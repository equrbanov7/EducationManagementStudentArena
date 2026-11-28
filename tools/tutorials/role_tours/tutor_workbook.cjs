// Render the first worksheet of the file actually downloaded by the synthetic tutor.
"use strict";
const { execFile } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { promisify } = require("node:util");
const run = promisify(execFile);

async function captureWorkbook(download, output, page) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "tutor-workbook-"));
  try {
    const workbook = path.join(temp, "schedule.xlsx");
    const pdf = path.join(temp, "schedule.pdf");
    await fs.copyFile(download, workbook);
    await run(
      "soffice",
      [
        "-env:UserInstallation=" + pathToFileURL(path.join(temp, "office")).href,
        "--headless",
        "--convert-to",
        'pdf:calc_pdf_Export:{"SinglePageSheets":{"type":"boolean","value":"true"}}',
        "--outdir",
        temp,
        workbook,
      ],
      { timeout: 30000 },
    );
    const { stdout: printed } = await run("pdftotext", ["-f", "1", "-l", "1", "-layout", pdf, "-"]);
    if (!["Nümunə-26", "İnformasiya sistemlərinə giriş", "08:30", "202"].every((s) => printed.includes(s))) {
      throw Error("Excel cədvəlində gözlənilən sınaq qrupu, dərs, saat və auditoriya tapılmadı.");
    }
    await run("pdftoppm", [
      "-f",
      "1",
      "-l",
      "1",
      "-singlefile",
      "-png",
      "-scale-to-x",
      "2000",
      "-scale-to-y",
      "-1",
      pdf,
      path.join(temp, "sheet"),
    ]);
    const preview = await page.context().newPage();
    try {
      const bytes = await fs.readFile(path.join(temp, "sheet.png"));
      // Show the workbook's printed cells and formatting, at its original column proportions.
      const detail = (label, side) =>
        "<section><h2>" + label + '</h2><div class="detail ' + side + '"><img alt=""></div></section>';
      await preview.setContent(
        [
          '<!doctype html><html lang="az"><meta charset="utf-8"><style>',
          "*{box-sizing:border-box}body{margin:0;background:#f4f6f9;color:#182638;font:18px system-ui,sans-serif}",
          "header{padding:18px 28px;background:white;border-bottom:1px solid #d3dce3}",
          "main{margin:20px 24px}figure,section{margin:0 0 18px;background:white;border:1px solid #c9d2db}",
          "h2,figcaption{font-size:18px;font-weight:600;margin:0;color:#245e4c;padding:10px 14px}",
          "img{display:block;width:100%;height:auto}.detail{position:relative;height:164px;overflow:hidden}",
          ".detail img{position:absolute;top:-84px;width:240%;max-width:none}.left img{left:0}.right img{right:0}",
          "</style><header>Excel · Qrupun dərs cədvəli</header><main><figure><figcaption>Seçilmiş həftə</figcaption>",
          '<img alt="Endirilmiş cədvəlin ilk vərəqi"></figure>',
          detail("Dərsin günü və saatı", "left"),
          detail("Fənn, müəllim və auditoriya", "right"),
          "</main></html>",
        ].join(""),
      );
      await preview.locator("img").evaluateAll(async (images, data) => {
        await Promise.all(
          images.map((img) => {
            img.src = "data:image/png;base64," + data;
            return img.decode();
          }),
        );
      }, bytes.toString("base64"));
      await preview.screenshot({ path: output, type: "jpeg", quality: 90, animations: "disabled" });
    } finally {
      await preview.close();
    }
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}
module.exports = { captureWorkbook };
