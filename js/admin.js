/* =========================================================
   GRAMMY ADMIN — owner panel
   ---------------------------------------------------------
   Signs in with Supabase Auth (email + password), then reads and
   writes the rooms, prices and settings tables. Only the owner's
   account is allowed to write (see supabase/schema.sql).
   ========================================================= */

(function () {
  "use strict";

  var CFG = window.ADMIN_CONFIG || {};
  var BACKEND = CFG.backend || {};
  var URL_BASE = String(BACKEND.supabaseUrl || "").replace(/\/+$/, "");
  var KEY = String(BACKEND.supabaseAnonKey || "");
  var TOKEN_KEY = "grammy-admin-token";

  /* Test mode: used only while no database is connected (see config.js → demo) */
  var DEMO = !(URL_BASE && KEY) && !!CFG.demo;
  var DEMO_KEY = "grammy-admin-demo";
  function demoRead() { try { return JSON.parse(localStorage.getItem(DEMO_KEY)) || {}; } catch (e) { return {}; } }
  function demoWrite(o) { try { localStorage.setItem(DEMO_KEY, JSON.stringify(o)); } catch (e) { /* ignore */ } }

  function $(id) { return document.getElementById(id); }
  function escapeHTML(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function clampInt(v, min, max) {
    var n = Math.floor(Number(v));
    if (!isFinite(n)) n = min;
    return Math.max(min, Math.min(max, n));
  }

  /* ---------- token (this tab only) ---------- */
  function getToken() { try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; } }
  function setToken(t) { try { sessionStorage.setItem(TOKEN_KEY, t); } catch (e) { /* ignore */ } }
  function clearToken() { try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ } }

  /* ---------- Supabase REST ---------- */
  function request(path, opts) {
    opts = opts || {};
    var headers = { apikey: KEY, Authorization: "Bearer " + (opts.token || getToken() || KEY) };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.prefer) headers.Prefer = opts.prefer;
    return fetch(URL_BASE + path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error(r.status + " " + t); });
      return r.status === 204 ? null : r.json();
    });
  }

  function signIn(email, password) {
    if (DEMO) {
      var d = CFG.demo;
      return email === d.email && password === d.password
        ? Promise.resolve("demo")
        : Promise.reject(new Error("bad credentials"));
    }
    return fetch(URL_BASE + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password })
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j.error_description || j.msg || "sign-in failed");
        return j.access_token;
      });
    });
  }

  function upsert(table, conflict, row) {
    if (DEMO) {
      var s = demoRead();
      s.occupied = s.occupied || {};
      s.prices = s.prices || {};
      if (table === "room_status") s.occupied[row.room_id] = row.occupied;
      if (table === "price_plans") s.prices[row.id] = row.price;
      if (table === "site_settings") s.showPrivate = row.value;
      demoWrite(s);
      return Promise.resolve();
    }
    return request("/rest/v1/" + table + "?on_conflict=" + conflict, {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: [row]
    });
  }

  /* current values from the database */
  var data = { occupied: {}, prices: {}, showPrivate: false };
  function load() {
    if (DEMO) {
      var s = demoRead();
      data = { occupied: s.occupied || {}, prices: s.prices || {}, showPrivate: s.showPrivate === true };
      return Promise.resolve();
    }
    return Promise.all([
      request("/rest/v1/room_status?select=room_id,occupied"),
      request("/rest/v1/price_plans?select=id,price"),
      request("/rest/v1/site_settings?select=key,value")
    ]).then(function (res) {
      data = { occupied: {}, prices: {}, showPrivate: false };
      res[0].forEach(function (r) { data.occupied[r.room_id] = Number(r.occupied); });
      res[1].forEach(function (p) { data.prices[p.id] = Number(p.price); });
      res[2].forEach(function (s) { if (s.key === "showPrivateRooms") data.showPrivate = s.value === true; });
    });
  }

  /* ---------- status line ---------- */
  var statusTimer = 0;
  function say(text, ok) {
    var el = $("status");
    el.textContent = text;
    el.classList.toggle("is-ok", !!ok);
    clearTimeout(statusTimer);
    statusTimer = setTimeout(function () { el.textContent = ""; }, 5000);
  }

  /* ---------- screens ---------- */
  function show(which) {
    $("gate").hidden = which !== "gate";
    $("panel").hidden = which !== "panel";
    $("setup").hidden = which !== "setup";
  }

  function logout(message) {
    clearToken();
    show("gate");
    $("gate-msg").textContent = message || "";
  }

  /* A rejected request usually means the sign-in has expired. */
  function handleError(err, fallback) {
    var msg = String(err && err.message || "");
    if (/^40[13]/.test(msg)) { logout("نشست شما تمام شده است. دوباره وارد شوید."); return; }
    say(fallback + (msg ? " (" + msg.slice(0, 140) + ")" : ""), false);
  }

  /* ---------- rooms ---------- */
  function roomTile(room) {
    var occupied = data.occupied[room.id] || 0;
    occupied = clampInt(occupied, 0, room.capacity);
    return '<article class="tile" data-room="' + escapeHTML(room.id) + '" data-capacity="' + room.capacity + '">' +
      '<header class="tile__head"><h3>' + escapeHTML(room.name) + '</h3>' +
      '<span class="tile__meta">کل تخت: ' + room.capacity + '</span></header>' +
      '<div class="stepper">' +
      '<button type="button" class="stepper__btn" data-act="dec" aria-label="کم کردن یک تخت">−</button>' +
      '<input type="number" class="stepper__input" min="0" max="' + room.capacity + '" step="1" value="' + occupied +
      '" inputmode="numeric" aria-label="تعداد تخت‌های پر در ' + escapeHTML(room.name) + '" data-saved="' + occupied + '">' +
      '<button type="button" class="stepper__btn" data-act="inc" aria-label="اضافه کردن یک تخت">+</button>' +
      '</div>' +
      '<p class="tile__info">پر: <b data-occ>' + occupied + '</b> از ' + room.capacity +
      ' · خالی: <b data-free>' + (room.capacity - occupied) + '</b></p>' +
      '<span class="tile__dirty" hidden>ذخیره نشده</span>' +
      '<button type="button" class="btn btn--small" data-act="apply">اعمال روی نقشه</button>' +
      '</article>';
  }

  function refreshRoomTile(tile) {
    var cap = Number(tile.getAttribute("data-capacity"));
    var input = tile.querySelector(".stepper__input");
    var occ = clampInt(input.value, 0, cap);
    input.value = occ;
    tile.querySelector("[data-occ]").textContent = occ;
    tile.querySelector("[data-free]").textContent = cap - occ;
    tile.querySelector(".tile__dirty").hidden = occ === Number(input.getAttribute("data-saved"));
  }

  function applyRoom(tile) {
    var id = tile.getAttribute("data-room");
    var cap = Number(tile.getAttribute("data-capacity"));
    var occ = clampInt(tile.querySelector(".stepper__input").value, 0, cap);
    say("در حال ذخیره…", true);
    upsert("room_status", "room_id", { room_id: id, occupied: occ, updated_at: new Date().toISOString() })
      .then(function () {
        say("اتاق " + id + " روی نقشه اعمال شد: " + (cap - occ) + " تخت خالی از " + cap + ".", true);
        return load().then(renderAll);
      })
      .catch(function (err) { handleError(err, "ذخیره نشد."); });
  }

  /* ---------- prices ---------- */
  function priceTile(plan) {
    var price = data.prices[plan.id];
    if (price === undefined) price = 0;
    return '<article class="tile" data-plan="' + escapeHTML(plan.id) + '">' +
      '<header class="tile__head"><h3>' + escapeHTML(plan.label) + '</h3>' +
      '<span class="tile__meta">' + escapeHTML(plan.period || "") + '</span></header>' +
      '<label class="price-field"><span>قیمت (' + escapeHTML(CFG.currency || "$") + ')</span>' +
      '<input type="number" class="price-field__input" min="0" step="1" value="' + Number(price) + '"></label>' +
      '<button type="button" class="btn btn--small" data-act="apply-price">اعمال قیمت</button>' +
      '</article>';
  }

  function applyPrice(tile) {
    var id = tile.getAttribute("data-plan");
    var price = Math.max(0, Math.round(Number(tile.querySelector(".price-field__input").value)));
    if (!isFinite(price)) { say("عدد قیمت معتبر نیست.", false); return; }
    say("در حال ذخیره…", true);
    upsert("price_plans", "id", { id: id, price: price })
      .then(function () {
        say("قیمت اعمال شد.", true);
        return load().then(renderAll);
      })
      .catch(function (err) { handleError(err, "ذخیره نشد."); });
  }

  function setPrivateVisible(on) {
    say("در حال ذخیره…", true);
    upsert("site_settings", "key", { key: "showPrivateRooms", value: on })
      .then(function () {
        say(on ? "اتاق‌های خصوصی در سایت نمایش داده می‌شوند." : "اتاق‌های خصوصی از سایت پنهان شد.", true);
        return load().then(renderAll);
      })
      .catch(function (err) { handleError(err, "ذخیره نشد."); });
  }

  /* ---------- render ---------- */
  function renderAll() {
    $("rooms").innerHTML = CFG.rooms.map(roomTile).join("");
    $("prices").innerHTML = CFG.plans.map(priceTile).join("");
    $("show-private").checked = data.showPrivate;
    if (CFG.siteUrl) { $("site-link").href = CFG.siteUrl; $("site-link").hidden = false; }
  }

  function openDashboard() {
    show("panel");
    load().then(renderAll).catch(function (err) { handleError(err, "اطلاعات بارگذاری نشد."); });
  }

  /* ---------- events ---------- */
  function setupEvents() {
    $("gate-form").addEventListener("submit", function (e) {
      e.preventDefault();
      $("gate-msg").textContent = "در حال ورود…";
      signIn($("gate-email").value.trim(), $("gate-pass").value)
        .then(function (token) {
          setToken(token);
          $("gate-msg").textContent = "";
          $("gate-pass").value = "";
          openDashboard();
        })
        .catch(function () { $("gate-msg").textContent = "ایمیل یا رمز اشتباه است."; });
    });

    $("btn-logout").addEventListener("click", function () { logout("از پنل خارج شدید."); });

    $("rooms").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-act]");
      if (!btn) return;
      var tile = btn.closest(".tile");
      var input = tile.querySelector(".stepper__input");
      var cap = Number(tile.getAttribute("data-capacity"));
      var now = clampInt(input.value, 0, cap);
      var act = btn.getAttribute("data-act");
      if (act === "inc") input.value = Math.min(cap, now + 1);
      if (act === "dec") input.value = Math.max(0, now - 1);
      if (act === "apply") { applyRoom(tile); return; }
      refreshRoomTile(tile);
    });
    $("rooms").addEventListener("input", function (e) {
      if (e.target.classList.contains("stepper__input")) refreshRoomTile(e.target.closest(".tile"));
    });

    $("prices").addEventListener("click", function (e) {
      var btn = e.target.closest('[data-act="apply-price"]');
      if (btn) applyPrice(btn.closest(".tile"));
    });
    $("show-private").addEventListener("change", function (e) { setPrivateVisible(e.target.checked); });
  }

  /* ---------- start ---------- */
  setupEvents();
  if (DEMO) {
    var note = $("mode-note");
    note.textContent = "حالت آزمایشی: تغییرات فقط در همین مرورگر ذخیره می‌شود و روی سایت عمومی دیده نمی‌شود.";
    note.hidden = false;
  }
  if (!DEMO && (!URL_BASE || !KEY)) {
    show("setup");
  } else if (getToken()) {
    openDashboard();
  } else {
    show("gate");
  }
})();
