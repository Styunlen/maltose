/* global wp, maltoseCustomizerConfig */
(function () {
  "use strict";

  var config = window.maltoseCustomizerConfig || {};
  var i18n = config.i18n || {};
  function t(key, fallback) {
    return typeof i18n[key] === "string" ? i18n[key] : fallback;
  }
  var SETTINGS = {
    head_html: "maltose_head_html",
    footer_copyright: "maltose_footer_copyright",
    footer_start_year: "maltose_footer_start_year",
    footer_html: "maltose_footer_html",
    left_sidebar: "maltose_left_sidebar",
  };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function parseModules(raw) {
    var parsed = raw;
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch (err) {
        parsed = null;
      }
    }
    if (!parsed || !Array.isArray(parsed.modules)) return [];
    return parsed.modules.filter(function (mod) {
      return mod && typeof mod === "object";
    });
  }

  function defaultModules() {
    return parseModules(config.modulesDefault);
  }

  function randomId() {
    return "custom-" + Math.random().toString(36).slice(2, 10);
  }

  function initSidebarControl(control) {
    if (!control || !control.container) return;
    var container = control.container.find(".maltose-sidebar-modules").get(0);
    if (!container || container.dataset.maltoseReady === "1") return;
    var settingId = container.getAttribute("data-setting-id") || SETTINGS.left_sidebar;
    var setting = wp.customize(settingId);
    if (!setting) return;
    container.dataset.maltoseReady = "1";

    var modules = parseModules(setting.get());
    if (!modules.length) modules = defaultModules();
    var syncing = false;

    function commit() {
      syncing = true;
      setting.set(JSON.stringify({ modules: modules }));
      syncing = false;
    }

    function move(index, delta) {
      var next = index + delta;
      if (next < 0 || next >= modules.length) return;
      var tmp = modules[index];
      modules[index] = modules[next];
      modules[next] = tmp;
      render();
      commit();
    }

    function render() {
      container.textContent = "";
      modules.forEach(function (mod, index) {
        var row = el("div", "maltose-sidebar-module");
        row.dataset.index = String(index);

        var head = el("div", "maltose-sidebar-module__head");
        var enabledLabel = el("label", "maltose-sidebar-module__enabled");
        var checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = mod.enabled !== false;
        checkbox.addEventListener("change", function () {
          mod.enabled = checkbox.checked;
          commit();
        });
        enabledLabel.appendChild(checkbox);
        enabledLabel.appendChild(el("span", "", mod.type === "custom" ? t("customModule", "自定义模块") : (config.builtinLabels && config.builtinLabels[mod.type]) || mod.type));
        head.appendChild(enabledLabel);

        var actions = el("span", "maltose-sidebar-module__actions");
        var up = el("button", "button-link maltose-sidebar-module__move", "↑");
        up.type = "button";
        up.setAttribute("aria-label", t("moveUp", "上移模块"));
        up.disabled = index === 0;
        up.addEventListener("click", function () { move(index, -1); });
        var down = el("button", "button-link maltose-sidebar-module__move", "↓");
        down.type = "button";
        down.setAttribute("aria-label", t("moveDown", "下移模块"));
        down.disabled = index === modules.length - 1;
        down.addEventListener("click", function () { move(index, 1); });
        actions.appendChild(up);
        actions.appendChild(down);
        if (mod.type === "custom") {
          var remove = el("button", "button-link maltose-sidebar-module__remove", t("remove", "删除"));
          remove.type = "button";
          remove.addEventListener("click", function () {
            modules.splice(index, 1);
            render();
            commit();
          });
          actions.appendChild(remove);
        }
        head.appendChild(actions);
        row.appendChild(head);

        if (mod.type === "custom") {
          var titleLabel = el("label", "maltose-sidebar-module__field");
          titleLabel.appendChild(el("span", "", t("title", "标题")));
          var titleInput = document.createElement("input");
          titleInput.type = "text";
          titleInput.value = mod.title || "";
          titleInput.placeholder = t("titlePlaceholder", "可选，例如：友情链接");
          titleInput.addEventListener("input", function () {
            mod.title = titleInput.value;
            commit();
          });
          titleLabel.appendChild(titleInput);
          row.appendChild(titleLabel);

          var htmlLabel = el("label", "maltose-sidebar-module__field");
          htmlLabel.appendChild(el("span", "", "HTML"));
          var textarea = document.createElement("textarea");
          textarea.rows = 4;
          textarea.value = mod.html || "";
          textarea.placeholder = t("htmlPlaceholder", "<a href=\"...\">链接</a>");
          textarea.addEventListener("input", function () {
            mod.html = textarea.value;
            commit();
          });
          htmlLabel.appendChild(textarea);
          row.appendChild(htmlLabel);
        } else if (mod.type === "copyright") {
          row.appendChild(el("p", "description", t("copyrightHelp", "使用页脚设置中的版权文案与年份。")));
        }

        container.appendChild(row);
      });

      var add = el("button", "button button-secondary maltose-sidebar-add", t("addModule", "+ 添加自定义模块"));
      add.type = "button";
      add.addEventListener("click", function () {
        modules.push({ id: randomId(), type: "custom", enabled: true, title: "", html: "" });
        render();
        commit();
      });
      container.appendChild(add);
    }

    setting.bind(function () {
      if (syncing) return;
      modules = parseModules(setting.get());
      if (!modules.length) modules = defaultModules();
      render();
    });

    render();
  }

  function attachSidebarControl(control) {
    if (!control || control.id !== SETTINGS.left_sidebar) return;
    if (control.deferred && control.deferred.embedded) {
      control.deferred.embedded.done(function () {
        initSidebarControl(control);
      });
    } else {
      initSidebarControl(control);
    }
  }

  function initAllSidebarControls() {
    wp.customize.control.each(function (control) {
      attachSidebarControl(control);
    });
  }

  function initPreviewBridge() {
    var token = config.previewToken || "";
    var restUrl = String(config.restUrl || "").replace(/\/+$/, "");
    if (!token || !restUrl) return;
    var timer = null;
    var saving = false;
    var pending = false;

    function collectValues() {
      var values = {};
      Object.keys(SETTINGS).forEach(function (key) {
        var setting = wp.customize(SETTINGS[key]);
        values[key] = setting ? setting.get() : "";
      });
      return values;
    }

    function tokenizedUrl(rawUrl) {
      var url = new URL(rawUrl, window.location.origin);
      url.searchParams.set("maltose_customize_preview", token);
      url.searchParams.set("_maltose_preview", String(Date.now()));
      return url.toString();
    }

    // The Astro preview is headless (no WordPress customize-preview script), so
    // previewer.refresh() would create a hidden iframe waiting for a handshake
    // that never arrives. Reload the visible preview iframe directly instead,
    // keeping its current path (e.g. a page the admin navigated to).
    function refreshPreview() {
      var previewer = wp.customize.previewer;
      if (!previewer) return;
      var iframe = null;
      if (previewer.preview && previewer.preview.iframe && previewer.preview.iframe.length) {
        iframe = previewer.preview.iframe.get(0);
      } else if (previewer.container) {
        iframe = previewer.container.find("iframe").get(0) || null;
      }
      var base = "";
      if (iframe) {
        try {
          var href = iframe.contentWindow && iframe.contentWindow.location && iframe.contentWindow.location.href;
          if (href && href !== "about:blank" && /^https?:\/\//i.test(href)) base = href;
        } catch (err) {
          base = "";
        }
        if (!base) base = iframe.getAttribute("src") || "";
      }
      if (!base && previewer.previewUrl) base = previewer.previewUrl.get() || "";
      if (!base) return;
      try {
        var next = tokenizedUrl(base);
        if (iframe) {
          iframe.src = next;
          return;
        }
        if (previewer.previewUrl) previewer.previewUrl.set(next);
      } catch (err) {
        if (previewer.refresh) previewer.refresh();
      }
    }

    function flush() {
      if (saving) {
        pending = true;
        return;
      }
      saving = true;
      fetch(restUrl + "/customization/preview", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-WP-Nonce": config.nonce || "",
        },
        body: JSON.stringify({ token: token, values: collectValues() }),
      })
        .then(function (res) {
          if (!res.ok) throw new Error("preview draft HTTP " + res.status);
          return res.json();
        })
        .then(function () {
          refreshPreview();
        })
        .catch(function (err) {
          if (window.console && console.error) console.error("[maltose customizer]", err);
        })
        .finally(function () {
          saving = false;
          if (pending) {
            pending = false;
            flush();
          }
        });
    }

    function schedule() {
      window.clearTimeout(timer);
      timer = window.setTimeout(flush, 400);
    }

    Object.keys(SETTINGS).forEach(function (key) {
      var setting = wp.customize(SETTINGS[key]);
      if (setting) setting.bind(schedule);
    });
  }

  if (typeof wp !== "undefined" && wp.customize) {
    wp.customize.bind("ready", function () {
      initAllSidebarControls();
      initPreviewBridge();
      wp.customize.control.bind("add", attachSidebarControl);
    });
  }
})();
