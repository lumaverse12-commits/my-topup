require("dotenv").config();
const express = require("express");
const apiRoutes = require("./api");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "1mb" }));

// Invalid JSON payload handler
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({
      code: 400,
      message: "Invalid JSON payload",
      data: null,
    });
  }
  next(err);
});

// Health endpoint
app.get("/health", (req, res) => {
  return res.status(200).json({
    code: 200,
    message: "server healthy",
    data: { status: "ok", timestamp: Date.now() },
  });
});

// Web UI (Login + Top-Up Panel)
app.get("/", (req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(`<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MyTopUp Panel</title>
  <style>
    * { box-sizing: border-box; font-family: Arial, sans-serif; }
    body { margin: 0; background: #0f172a; color: #f8fafc; display: flex; justify-content: center; align-items: center; min-height: 100vh; padding: 16px; }
    .card { width: 100%; max-width: 460px; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px; box-shadow: 0 10px 30px rgba(0,0,0,0.4); }
    h2 { margin: 0 0 6px; font-size: 22px; }
    p.sub { margin: 0 0 20px; color: #94a3b8; font-size: 13px; }
    label { display: block; margin-bottom: 6px; font-size: 13px; color: #cbd5e1; }
    input, select { width: 100%; padding: 11px 12px; margin-bottom: 14px; border-radius: 8px; border: 1px solid #475569; background: #0f172a; color: #fff; font-size: 14px; }
    button { width: 100%; padding: 12px; border: none; border-radius: 8px; background: #2563eb; color: #fff; font-size: 15px; font-weight: bold; cursor: pointer; }
    button:hover { background: #1d4ed8; }
    button:disabled { background: #475569; cursor: not-allowed; }
    .hidden { display: none; }
    .status-box { margin-top: 16px; padding: 12px; border-radius: 8px; font-size: 13px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
    .ok { background: rgba(22, 163, 74, 0.18); border: 1px solid #16a34a; color: #bbf7d0; }
    .err { background: rgba(220, 38, 38, 0.18); border: 1px solid #dc2626; color: #fecaca; }
    .topbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; padding-bottom: 10px; border-bottom: 1px solid #334155; font-size: 13px; color: #94a3b8; }
    .logout-btn { width: auto; padding: 6px 12px; font-size: 12px; background: #334155; }
    .logout-btn:hover { background: #475569; }
  </style>
</head>
<body>
  <div class="card">
    <div id="loginView">
      <h2>সার্ভার লগইন</h2>
      <p class="sub">আপনার অ্যাডমিন/অপারেটর আইডি দিয়ে লগইন করুন</p>
      <label for="accountId">Account / Admin ID</label>
      <input id="accountId" type="text" value="admin_1" placeholder="যেমন: admin_1" />
      <button id="loginBtn" onclick="handleLogin()">লগইন করুন</button>
      <div id="loginMsg" class="status-box hidden"></div>
    </div>

    <div id="panelView" class="hidden">
      <div class="topbar">
        <span id="loggedUser">লগইন আছে</span>
        <button class="logout-btn" onclick="handleLogout()">লগআউট</button>
      </div>
      <h2>কয়েন টপ-আপ ও অ্যাক্টিভেশন</h2>
      <p class="sub">পেমেন্ট পাওয়ার পর UID ও প্যাকেজ বা কাস্টম ভ্যালু দিয়ে সাবমিট করুন</p>

      <label for="targetUserId">টার্গেট ইউজার আইডি (UID)</label>
      <input id="targetUserId" type="text" placeholder="যেমন: 9001234" />

      <label for="packageSelect">প্যাকেজ সিলেক্ট করুন</label>
      <select id="packageSelect" onchange="toggleCustom()">
        <option value="pkg_5m">5 Million (5m)</option>
        <option value="pkg_10m">10 Million (10m)</option>
        <option value="pkg_100m">100 Million (100m)</option>
        <option value="pkg_1000m">1000 Million (1000m)</option>
        <option value="CUSTOM">Custom Amount (যেমন: 50m)</option>
      </select>

      <div id="customWrap" class="hidden">
        <label for="customAmount">কাস্টম কয়েন পরিমাণ (যেমন: 50m)</label>
        <input id="customAmount" type="text" placeholder="যেমন: 50m বা 250m" />
      </div>

      <button id="submitBtn" onclick="handleTopup()">সাবমিট ও কয়েন পাঠান</button>
      <div id="panelMsg" class="status-box hidden"></div>
    </div>
  </div>

  <script>
    let token = localStorage.getItem("mytopup_token") || "";
    let activeUser = localStorage.getItem("mytopup_user") || "";

    function showBox(el, type, text) {
      el.className = "status-box " + type;
      el.textContent = text;
      el.classList.remove("hidden");
    }

    function syncView() {
      const loginView = document.getElementById("loginView");
      const panelView = document.getElementById("panelView");
      if (token) {
        loginView.classList.add("hidden");
        panelView.classList.remove("hidden");
        document.getElementById("loggedUser").textContent = "আইডি: " + activeUser;
      } else {
        panelView.classList.add("hidden");
        loginView.classList.remove("hidden");
      }
    }

    function toggleCustom() {
      const val = document.getElementById("packageSelect").value;
      document.getElementById("customWrap").classList.toggle("hidden", val !== "CUSTOM");
    }

    async function handleLogin() {
      const btn = document.getElementById("loginBtn");
      const msg = document.getElementById("loginMsg");
      const accountId = document.getElementById("accountId").value.trim();

      if (!accountId) {
        return showBox(msg, "err", "Account ID দিন।");
      }

      btn.disabled = true;
      btn.textContent = "লগইন হচ্ছে...";
      try {
        const res = await fetch("/api/v1/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accountId, deviceId: "web_panel", appVersion: "1.0.0" })
        });
        const data = await res.json();
        if (res.ok && data.data && data.data.session_token) {
          token = data.data.session_token;
          activeUser = data.data.main_user_id;
          localStorage.setItem("mytopup_token", token);
          localStorage.setItem("mytopup_user", activeUser);
          showBox(msg, "ok", "লগইন সফল হয়েছে!");
          setTimeout(() => {
            msg.classList.add("hidden");
            syncView();
          }, 400);
        } else {
          showBox(msg, "err", data.message || "লগইন ব্যর্থ হয়েছে।");
        }
      } catch (e) {
        showBox(msg, "err", "সার্ভারের সাথে সংযোগ করা যায়নি।");
      } finally {
        btn.disabled = false;
        btn.textContent = "লগইন করুন";
      }
    }

    async function handleTopup() {
      const btn = document.getElementById("submitBtn");
      const msg = document.getElementById("panelMsg");
      const targetUserId = document.getElementById("targetUserId").value.trim();
      const pkg = document.getElementById("packageSelect").value;
      const customAmount = document.getElementById("customAmount").value.trim();

      if (!targetUserId) {
        return showBox(msg, "err", "টার্গেট ইউজার আইডি (UID) দিন।");
      }

      const payload = {
        targetUserId,
        activate: true,
        note: "Web panel topup"
      };

      if (pkg === "CUSTOM") {
        if (!customAmount) {
          return showBox(msg, "err", "কাস্টম পরিমাণ (যেমন: 50m) লিখুন।");
        }
        payload.customAmount = customAmount;
      } else {
        payload.packageId = pkg;
      }

      btn.disabled = true;
      btn.textContent = "কয়েন পাঠানো হচ্ছে...";
      msg.classList.add("hidden");

      try {
        await new Promise((r) => setTimeout(r, 900));
        const res = await fetch("/api/v1/topup/send-coins", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token
          },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok && data.data) {
          showBox(
            msg,
            "ok",
            "সাকসেস! কয়েন আইডিতে জমা হয়েছে।\\n" +
            "UID: " + data.data.target_user_id + "\\n" +
            "স্ট্যাটাস: " + data.data.status + "\\n" +
            "পাঠানো কয়েন: " + Number(data.data.sent_amount).toLocaleString() + "\\n" +
            "বর্তমান ব্যালেন্স: " + Number(data.data.coin_balance).toLocaleString()
          );
        } else {
          showBox(msg, "err", data.message || "টপ-আপ ব্যর্থ হয়েছে।");
        }
      } catch (e) {
        showBox(msg, "err", "রিকোয়েস্ট পাঠাতে সমস্যা হয়েছে।");
      } finally {
        btn.disabled = false;
        btn.textContent = "সাবমিট ও কয়েন পাঠান";
      }
    }

    function handleLogout() {
      token = "";
      activeUser = "";
      localStorage.removeItem("mytopup_token");
      localStorage.removeItem("mytopup_user");
      syncView();
    }

    syncView();
  </script>
</body>
</html>`);
});

// Main API routes
app.use("/api/v1", apiRoutes);

// 404 fallback handler
app.use((req, res) => {
  return res.status(404).json({
    code: 404,
    message: `Not found: ${req.method} ${req.originalUrl}`,
    data: null,
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error("Server error:", err);
  return res.status(500).json({
    code: 500,
    message: "Internal server error",
    data: null,
  });
});

app.listen(PORT, () => {
  console.log(`Custom backend listening on port ${PORT}`);
});