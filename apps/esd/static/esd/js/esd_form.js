/* Yeni sənəd / qaralama forması. Saxlama ardıcıllığı: rekvizitlər → əsas fayl → qoşmalar → marşrut; hər uğurlu
 * addım yadda qalır, ona görə xətadan sonra təkrar basmaq ikinci sənəd və ya ikinci qoşma yaratmır.
 */
(function (window) {
    "use strict";

    var MB = 1024 * 1024;

    function setup(form) {
        var esd = window.EsdCabinet;
        var state = JSON.parse(document.getElementById("esdFormState").textContent);
        var id = form.getAttribute("data-id");
        var busy = false;
        var main = form.querySelector("[data-esd-main]");
        var picker = form.querySelector("[data-esd-attachment]");
        var mainName = form.querySelector("[data-esd-main-name]");
        var fileList = form.querySelector("[data-esd-attachments]");
        var fileTemplate = form.querySelector("[data-esd-file-template]");
        var dialog = document.getElementById("esdSendDialog");
        var pending = [];
        var route = window.EsdRoute.attach(form.querySelector("[data-esd-route]"), state.steps, sync);

        function text(name) {
            return form.getAttribute("data-text-" + name) || "";
        }

        function url(name, second) {
            var empty = form.getAttribute("data-placeholder-id");
            var address = form.getAttribute("data-url-" + name).replace(empty, id);
            return second ? address.replace(empty, second) : address;
        }

        function field(name) {
            return form.elements[name];
        }

        function direction() {
            var fixed = form.querySelector("[data-esd-direction]");
            return fixed ? fixed.getAttribute("data-esd-direction") : field("direction").value;
        }

        function hasMain() {
            return !!(main.files[0] || state.main_file);
        }

        function mainIsPdf() {
            if (main.files[0]) {
                return /\.pdf$/i.test(main.files[0].name);
            }
            return !!state.main_file && state.main_file.content_type === "application/pdf";
        }

        function needsPdf() {
            return route.has("sign") && hasMain() && !mainIsPdf();
        }

        function row(name, remove) {
            var node = fileTemplate.content.firstElementChild.cloneNode(true);
            node.querySelector("[data-name]").textContent = name;
            node.querySelector("[data-remove]").addEventListener("click", remove);
            fileList.appendChild(node);
        }

        function sync() {
            form.querySelector("[data-esd-correspondent]").hidden = direction() === "internal";
            form.querySelector("[data-esd-pdf-warning]").hidden = !needsPdf();
            mainName.hidden = !state.main_file || !!main.files[0];
            mainName.textContent = state.main_file ? state.main_file.name : "";
            fileList.textContent = "";
            state.attachments.forEach(function (item) {
                row(item.name, function () {
                    removeSaved(item);
                });
            });
            pending.forEach(function (file) {
                row(file.name, function () {
                    pending.splice(pending.indexOf(file), 1);
                    sync();
                });
            });
        }

        /** Serverdəki cari versiyanın faylları (versiya dəyişəndə qoşmaların id-si də dəyişir). */
        function take(document) {
            id = document.id;
            var version = document.versions.filter(function (item) {
                return item.id === document.current_version;
            })[0];
            state.main_file = version ? { name: version.name, content_type: version.content_type } : null;
            state.attachments = version ? version.attachments : [];
            sync();
        }

        function post(address, options) {
            return window.EMSCore.fetchJSON(address, Object.assign({ method: "POST" }, options)).then(function (reply) {
                if (reply.document) {
                    take(reply.document);
                }
                return reply;
            });
        }

        function upload(address, file) {
            var body = new FormData();
            body.append("file", file);
            return post(address, { body: body });
        }

        function run(work) {
            if (busy) {
                return Promise.resolve();
            }
            busy = true;
            form.setAttribute("aria-busy", "true");
            form.querySelectorAll("[data-esd-save], [data-esd-send]").forEach(function (button) {
                button.disabled = true;
            });
            esd.showError(form, "");
            return work()
                .catch(function (error) {
                    esd.showError(form, esd.errorText(error));
                })
                .then(function () {
                    busy = false;
                    form.removeAttribute("aria-busy");
                    form.querySelectorAll("[data-esd-save], [data-esd-send]").forEach(function (button) {
                        button.disabled = false;
                    });
                });
        }

        function removeSaved(item) {
            run(function () {
                return post(url("attachment-remove", item.id), { data: {} });
            });
        }

        function values() {
            var outside = direction() !== "internal";
            return {
                subject: field("subject").value,
                summary: field("summary").value,
                confidentiality: field("confidentiality").value,
                due_date: field("due_date").value,
                correspondent: outside ? field("correspondent").value : "",
                external_number: outside ? field("external_number").value : "",
                external_date: outside ? field("external_date").value : "",
            };
        }

        /** Boş sətir — hər şey qaydasındadır; əks halda göstəriləcək mətnin açarı. */
        function problem(send) {
            if (!id && !field("kind").value) return "kind";
            if (field("subject").value.trim().length < 3) return "subject";
            if (route.pending()) return "pending-step";
            if (route.size() && !hasMain()) return "file";
            if (send && !hasMain()) return "file-send";
            if (send && !route.size()) return "route-send";
            if (send && needsPdf()) return "pdf";
            return "";
        }

        function save() {
            var data = values();
            var first = id
                ? post(url("update"), { data: data })
                : post(form.getAttribute("data-url-create"), {
                      data: Object.assign({ kind: field("kind").value, direction: direction() }, data),
                  });
            return first
                .then(function () {
                    if (!main.files[0]) return null;
                    return upload(url("file"), main.files[0]).then(function () {
                        main.value = "";
                        sync();
                    });
                })
                .then(function nextFile() {
                    if (!pending.length) return null;
                    return upload(url("attachment"), pending[0]).then(function () {
                        pending.shift();
                        sync();
                        return nextFile();
                    });
                })
                .then(function () {
                    if (!route.isDirty()) return null;
                    return post(url("route"), { data: { steps: route.payload() } }).then(route.clean);
                });
        }

        function askToSend() {
            var list = dialog.querySelector("[data-esd-first]");
            list.textContent = "";
            route.first().forEach(function (line) {
                var item = document.createElement("li");
                item.textContent = line;
                list.appendChild(item);
            });
            esd.showError(dialog, "");
            window.EMSOverlay.open(dialog);
        }

        form.addEventListener("submit", function (event) {
            event.preventDefault();
            var send = !!event.submitter && event.submitter.value === "send";
            var wrong = problem(send);
            if (wrong) {
                esd.showError(form, text(wrong));
                return;
            }
            run(function () {
                return save().then(function () {
                    if (send) {
                        askToSend();
                    } else {
                        window.EMSToast.show(text("saved"), "success");
                        esd.go(url("page"));
                    }
                });
            });
        });

        dialog.querySelector("[data-esd-send-confirm]").addEventListener("click", function (event) {
            var button = event.currentTarget;
            button.disabled = true;
            window.EMSCore.fetchJSON(url("submit"), { method: "POST", data: {} })
                .then(function () {
                    window.EMSOverlay.close(dialog);
                    window.EMSToast.show(text("sent"), "success");
                    esd.go(url("page"));
                })
                .catch(function (error) {
                    button.disabled = false;
                    esd.showError(dialog, esd.errorText(error));
                });
        });

        main.addEventListener("change", function () {
            if (main.files[0] && main.files[0].size > Number(form.getAttribute("data-main-mb")) * MB) {
                main.value = "";
                esd.showError(form, text("size"));
            } else {
                esd.showError(form, "");
            }
            sync();
        });

        picker.addEventListener("change", function () {
            var limit = Number(form.getAttribute("data-attachment-mb")) * MB;
            var wrong = "";
            Array.prototype.forEach.call(picker.files, function (file) {
                if (file.size > limit) {
                    wrong = "size";
                } else if (state.attachments.length + pending.length >= Number(form.getAttribute("data-max-attachments"))) {
                    wrong = "attachments";
                } else {
                    pending.push(file);
                }
            });
            picker.value = "";
            esd.showError(form, wrong ? text(wrong) : "");
            sync();
        });

        if (field("kind")) {
            field("kind").addEventListener("change", function () {
                var option = field("kind").selectedOptions[0];
                if (option && option.getAttribute("data-direction")) {
                    field("direction").value = option.getAttribute("data-direction");
                    window.EMSBootstrapSelect.refresh(field("direction"));
                }
                sync();
            });
            field("direction").addEventListener("change", sync);
        }
        sync();
        form.querySelectorAll("[data-esd-save], [data-esd-send]").forEach(function (button) {
            button.disabled = false;
        });
    }

    /* Bölmə yerində dəyişəndə skriptlərin yüklənmə sırası qarantiyalı deyil: hansı asılılıq sonuncu gəlsə,
     * formanı o başladır (`esd_route.js` / `esd_cabinet.js`). Ona qədər düymələr sönülüdür. */
    window.EsdFormStart = function () {
        var form = document.querySelector("form[data-esd-document-form]");
        if (form && window.EsdRoute && window.EsdCabinet && !form.hasAttribute("data-esd-ready")) {
            form.setAttribute("data-esd-ready", "1");
            setup(form);
        }
    };
    window.EMSReady(window.EsdFormStart);
})(window);
