// Təcrübə modullarına ötürülən dəst (ctx.kit). Modullar kit-i özləri import ETMİR —
// otaq (room.js) onu mount(ctx) ilə verir ki, bütün təcrübələr eyni nüsxəni işlətsin.
import {createStage} from "./stage.js";
import * as draw from "./draw.js";
import * as fx from "./fx.js";
import {createChart, createPanel, fmt} from "./panel.js";
import * as mathexpr from "./mathexpr.js";
import * as chem from "./chem.js";
import {createSound} from "./sound.js";

export const kit = {createStage, draw, fx, ease: fx.ease, createPanel, createChart, fmt, mathexpr, chem, createSound};
