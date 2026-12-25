// «Dizayn» otağı · virtual sərgi zalı (2026-12-25). Tapşırıq yoxdur: gəzmək, əsər göndərmək, sərgi qurmaq üçündür.
import {mountGallery} from "../gallery/app.js";

export default {
    id: "design_gallery", title: "Virtual sərgi", goal: "Zalda gəzin, əsərə yaxınlaşın, öz işinizi sərgiyə göndərin.",
    renderer: "dom", layout: "wide", exports: false, pausable: false, restoreToast: false, tasks: [],
    mount: mountGallery,
};
