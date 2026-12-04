const express = require("express");
const router = express.Router();

const { sessions, users, PACKAGES, getOrCreateUser } = require("./store");
const { requireAuth } = require("./auth");
const {
  createOrder,
  confirmOrder,
  activateUser,
  sendCoins,
} = require("./topupController");

const ok = (res, data = {}, message = "success") =>
  res.status(200).json({ code: 200, message, data });

const fail = (res, statusCode, message, data = null) =>
  res.status(statusCode).json({ code: statusCode, message, data });

router.post("/auth/login", (req, res) => {
  const { accountId, deviceId, appVersion } = req.body || {};
  if (!accountId || String(accountId).trim() === "") {
    return fail(res, 400, "accountId is required");
  }

  const user = getOrCreateUser(accountId);
  const sessionToken = `tok_${user.main_user_id}_${Date.now()}`;

  sessions.set(sessionToken, {
    main_user_id: user.main_user_id,
    device_id: deviceId || null,
    app_version: appVersion || null,
    created_at: Date.now(),
  });

  return ok(
    res,
    {
      main_user_id: user.main_user_id,
      session_token: sessionToken,
      status: user.status,
      coin_balance: user.coin_balance,
    },
    "login success"
  );
});

router.get("/auth/verify", requireAuth, (req, res) => {
  const user = getOrCreateUser(req.session.main_user_id);
  return ok(
    res,
    {
      verified: true,
      main_user_id: user.main_user_id,
      status: user.status,
      coin_balance: user.coin_balance,
    },
    "session verified"
  );
});

router.get("/packages", requireAuth, (req, res) => {
  return ok(
    res,
    {
      packages: PACKAGES,
      custom_supported: true,
      custom_examples: ["50m", "250m", "500m", "2000m"],
    },
    "packages fetched"
  );
});

router.post("/user/activate", requireAuth, activateUser);

router.get("/user/:mainUserId", requireAuth, (req, res) => {
  const mainUserId = String(req.params.mainUserId || "").trim();
  const user = users.get(mainUserId);
  if (!user) {
    return fail(res, 404, "User not found");
  }

  return ok(res, user, "user fetched");
});

router.post("/topup/create-order", requireAuth, createOrder);
router.post("/topup/confirm", requireAuth, confirmOrder);
router.post("/topup/send-coins", requireAuth, sendCoins);

module.exports = router;