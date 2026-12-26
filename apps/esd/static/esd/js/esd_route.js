/* Marşrutun qurulması. Vəziyyət düz siyahıdır: `parallel` — «əvvəlki ilə eyni vaxtda»; sıra nömrəsi ondan hesablanır.
 * İstifadə: `EsdRoute.attach(root, steps, onChange)` → `{ payload(), has(action), size(), isDirty(), clean(), pending() }`.
 */
(function (window) {
    "use strict";

    if (window.EsdRoute) {
        return;
    }

    function fromServer(rows) {
        return rows.map(function (row, index) {
            return {
                action: row.action,
                assignee: row.assignee,
                person: row.person,
                due_date: row.due_date || "",
                parallel: index > 0 && rows[index - 1].order === row.order,
            };
        });
    }

    function numbered(steps) {
        var order = 0;
        return steps.map(function (step, index) {
            order += index > 0 && step.parallel ? 0 : 1;
            return { order: order, action: step.action, assignee: step.assignee, due_date: step.due_date || null };
        });
    }

    function hasTwin(steps) {
        var seen = {};
        return numbered(steps).some(function (row) {
            var key = [row.order, row.action, row.assignee].join("|");
            var known = seen[key];
            seen[key] = true;
            return known;
        });
    }

    function attach(root, rows, onChange) {
        var steps = fromServer(rows);
        var dirty = false;
        var list = root.querySelector("[data-esd-steps]");
        var template = root.querySelector("[data-esd-step-template]");
        var actionSelect = root.querySelector("[data-esd-step-action]");
        var due = root.querySelector("[data-esd-step-due]");
        var errorBox = root.querySelector("[data-esd-route-error]");
        var holder = root.querySelector(".js-esd-person");
        var picker = window.EMSSearchableSelect.create(holder, {
            url: holder.getAttribute("data-url"),
            multi: false,
            skeleton: true,
            emptyText: holder.getAttribute("data-text-empty"),
        });

        function fail(name) {
            errorBox.textContent = name ? root.getAttribute("data-text-" + name) : "";
            errorBox.hidden = !name;
        }

        function actionLabel(value) {
            var option = actionSelect.querySelector('option[value="' + value + '"]');
            return option ? option.textContent : value;
        }

        function change(next) {
            if (hasTwin(next)) {
                fail("twin");
                render();
                return false;
            }
            steps = next;
            dirty = true;
            fail("");
            render();
            onChange();
            return true;
        }

        function draw(step, index, order) {
            var row = template.content.firstElementChild.cloneNode(true);
            row.setAttribute("data-index", String(index));
            row.classList.toggle("is-parallel", index > 0 && step.parallel);
            row.querySelector("[data-no]").textContent = String(order);
            row.querySelector("[data-action]").textContent = actionLabel(step.action);
            row.querySelector("[data-person]").textContent = step.person;
            if (step.due_date) {
                row.querySelector("[data-due]").hidden = false;
                row.querySelector("[data-due-value]").textContent = step.due_date.split("-").reverse().join(".");
            }
            row.querySelector("[data-parallel-row]").hidden = index === 0;
            row.querySelector("[data-parallel]").checked = index > 0 && step.parallel;
            row.querySelector('[data-move="-1"]').disabled = index === 0;
            row.querySelector('[data-move="1"]').disabled = index === steps.length - 1;
            return row;
        }

        function render() {
            var orders = numbered(steps);
            list.textContent = "";
            steps.forEach(function (step, index) {
                list.appendChild(draw(step, index, orders[index].order));
            });
            root.querySelector("[data-esd-steps-empty]").hidden = steps.length > 0;
        }

        function copy() {
            return steps.map(function (step) {
                return Object.assign({}, step);
            });
        }

        function indexOf(node) {
            return Number(node.closest("[data-index]").getAttribute("data-index"));
        }

        list.addEventListener("click", function (event) {
            var button = event.target.closest("button");
            if (!button) {
                return;
            }
            var index = indexOf(button);
            var next = copy();
            if (button.hasAttribute("data-remove")) {
                next.splice(index, 1);
                change(next);
                return;
            }
            var step = Number(button.getAttribute("data-move"));
            var moved = next.splice(index, 1)[0];
            next.splice(index + step, 0, moved);
            if (change(next)) {
                var same = list.querySelector('[data-index="' + (index + step) + '"] [data-move="' + step + '"]');
                (same && !same.disabled ? same : list.children[index + step].querySelector("[data-remove]")).focus();
            }
        });

        list.addEventListener("change", function (event) {
            if (event.target.matches("[data-parallel]")) {
                var next = copy();
                next[indexOf(event.target)].parallel = event.target.checked;
                change(next);
            }
        });

        root.querySelector("[data-esd-step-add]").addEventListener("click", function () {
            if (!picker.value()) {
                fail("person");
                return;
            }
            if (steps.length >= Number(root.getAttribute("data-max-steps"))) {
                fail("limit");
                return;
            }
            var step = {
                action: actionSelect.value,
                assignee: String(picker.value()),
                person: picker.text(),
                due_date: due.value,
                parallel: false,
            };
            if (change(copy().concat(step))) {
                picker.reset();
                due.value = "";
            }
        });

        render();
        return {
            payload: function () {
                return numbered(steps);
            },
            has: function (action) {
                return steps.some(function (step) {
                    return step.action === action;
                });
            },
            size: function () {
                return steps.length;
            },
            first: function () {
                return numbered(steps)
                    .filter(function (row) {
                        return row.order === 1;
                    })
                    .map(function (row, index) {
                        return actionLabel(row.action) + ": " + steps[index].person;
                    });
            },
            isDirty: function () {
                return dirty;
            },
            clean: function () {
                dirty = false;
            },
            pending: function () {
                return !!picker.value();
            },
        };
    }

    window.EsdRoute = { attach: attach };

    if (window.EsdFormStart) {
        window.EMSReady(window.EsdFormStart);
    }
})(window);
