const {
  users,
  orders,
  PACKAGES,
  parseCoinValue,
  getOrCreateUser,
  recordLedger,
  recordActivation,
} = require("./store");

const ok = (res, data = {}, message = "success") =>
  res.status(200).json({ code: 200, message, data });

const fail = (res, statusCode, message, data = null) =>
  res.status(statusCode).json({ code: statusCode, message, data });

function createOrder(req, res) {
  const {
    idempotencyKey,
    targetUserId,
    packageId,
    coinAmount = 0,
    bonusAmount = 0,
    price = 0,
    currency = "BDT",
  } = req.body || {};

  if (!idempotencyKey || !targetUserId || !packageId) {
    return fail(res, 400, "idempotencyKey, targetUserId, and packageId are required");
  }

  const userKey = String(targetUserId).trim();
  getOrCreateUser(userKey);

  for (const existing of orders.values()) {
    if (existing.idempotency_key === String(idempotencyKey).trim()) {
      return ok(res, existing, "existing order returned");
    }
  }

  const orderId = `ord_${Date.now()}`;
  const coins = Number(coinAmount) || 0;
  const bonus = Number(bonusAmount) || 0;

  const orderRecord = {
    order_id: orderId,
    idempotency_key: String(idempotencyKey).trim(),
    target_user_id: userKey,
    package_id: String(packageId),
    coin_amount: coins,
    bonus_amount: bonus,
    total_credit: coins + bonus,
    price: Number(price) || 0,
    currency,
    status: "PENDING",
    created_at: Date.now(),
  };

  orders.set(orderId, orderRecord);
  return ok(res, orderRecord, "order created");
}

function confirmOrder(req, res) {
  const { orderId } = req.body || {};
  if (!orderId) {
    return fail(res, 400, "orderId is required");
  }

  const order = orders.get(String(orderId).trim());
  if (!order) {
    return fail(res, 404, "Order not found");
  }

  const user = users.get(order.target_user_id);
  if (!user) {
    return fail(res, 404, "Target user not found");
  }

  if (order.status === "COMPLETED") {
    return ok(
      res,
      {
        order_id: order.order_id,
        status: "COMPLETED",
        coin_balance: user.coin_balance,
      },
      "order already completed"
    );
  }

  const balanceBefore = user.coin_balance;
  const balanceAfter = balanceBefore + order.total_credit;
  user.coin_balance = balanceAfter;
  user.status = "ACTIVE";
  if (!user.activated_at) {
    user.activated_at = Date.now();
  }

  order.status = "COMPLETED";
  order.completed_at = Date.now();

  recordLedger({
    order_id: order.order_id,
    main_user_id: user.main_user_id,
    delta: order.total_credit,
    balance_before: balanceBefore,
    balance_after: balanceAfter,
    type: "ORDER_CONFIRM",
  });

  return ok(
    res,
    {
      order_id: order.order_id,
      target_user_id: user.main_user_id,
      status: order.status,
      balance_before: balanceBefore,
      balance_after: balanceAfter,
    },
    "order completed and credited"
  );
}

function activateUser(req, res) {
  const {
    targetUserId,
    paymentMethod = "bKash/Nagad",
    paymentRef = null,
    packageId = null,
    customAmount = null,
  } = req.body || {};

  if (!targetUserId || String(targetUserId).trim() === "") {
    return fail(res, 400, "targetUserId is required");
  }

  const user = getOrCreateUser(String(targetUserId).trim());
  user.status = "ACTIVE";
  user.activated_at = Date.now();
  user.payment_method = paymentMethod;
  user.payment_ref = paymentRef;

  let addedCoins = 0;
  const balanceBefore = user.coin_balance;

  if (packageId) {
    const pkg = PACKAGES.find(
      (p) => p.id === String(packageId).trim() || p.short === String(packageId).trim().toLowerCase()
    );
    if (!pkg) {
      return fail(res, 400, "Invalid packageId. Use pkg_5m, pkg_10m, pkg_100m, pkg_1000m or 5m/10m/100m/1000m");
    }
    addedCoins = pkg.coins;
  } else if (customAmount !== null && customAmount !== undefined && String(customAmount).trim() !== "") {
    const parsed = parseCoinValue(customAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return fail(res, 400, "Invalid customAmount (example: 50m)");
    }
    addedCoins = parsed;
  }

  if (addedCoins > 0) {
    user.coin_balance = balanceBefore + addedCoins;
    recordLedger({
      order_id: `act_${Date.now()}`,
      main_user_id: user.main_user_id,
      delta: addedCoins,
      balance_before: balanceBefore,
      balance_after: user.coin_balance,
      type: "MANUAL_ACTIVATE_CREDIT",
      payment_method: paymentMethod,
      payment_ref: paymentRef,
    });
  }

  const activationRecord = recordActivation({
    main_user_id: user.main_user_id,
    status: user.status,
    payment_method: paymentMethod,
    payment_ref: paymentRef,
    added_coins: addedCoins,
    coin_balance: user.coin_balance,
  });

  return ok(
    res,
    {
      user,
      added_coins: addedCoins,
      activation: activationRecord,
    },
    "user activated successfully"
  );
}

function sendCoins(req, res) {
  const {
    targetUserId,
    packageId,
    amount,
    customAmount,
    activate = true,
    note = "manual server send",
  } = req.body || {};

  if (!targetUserId || String(targetUserId).trim() === "") {
    return fail(res, 400, "targetUserId is required");
  }

  let creditAmount = NaN;
  let selectedPackage = null;

  if (packageId) {
    selectedPackage = PACKAGES.find(
      (p) => p.id === String(packageId).trim() || p.short === String(packageId).trim().toLowerCase()
    );
    if (!selectedPackage) {
      return fail(res, 400, "Invalid packageId");
    }
    creditAmount = selectedPackage.coins;
  } else {
    const rawVal =
      customAmount !== undefined && customAmount !== null && String(customAmount).trim() !== ""
        ? customAmount
        : amount;
    creditAmount = parseCoinValue(rawVal);
  }

  if (!Number.isFinite(creditAmount) || creditAmount <= 0) {
    return fail(res, 400, "Provide a valid packageId or amount/customAmount (e.g. 5m, 10m, 50m, 100m, 1000m)");
  }

  const user = getOrCreateUser(String(targetUserId).trim());
  const balanceBefore = user.coin_balance;
  const balanceAfter = balanceBefore + creditAmount;

  user.coin_balance = balanceAfter;
  if (activate) {
    user.status = "ACTIVE";
    if (!user.activated_at) {
      user.activated_at = Date.now();
    }
  }

  const transferId = `snd_${Date.now()}`;
  recordLedger({
    order_id: transferId,
    main_user_id: user.main_user_id,
    delta: creditAmount,
    balance_before: balanceBefore,
    balance_after: balanceAfter,
    type: "DIRECT_SEND",
    package_id: selectedPackage ? selectedPackage.id : "CUSTOM",
    note,
  });

  return ok(
    res,
    {
      transfer_id: transferId,
      target_user_id: user.main_user_id,
      status: user.status,
      package: selectedPackage ? selectedPackage.label : "Custom",
      sent_amount: creditAmount,
      balance_before: balanceBefore,
      balance_after: balanceAfter,
      coin_balance: user.coin_balance,
      note,
    },
    "coins sent successfully"
  );
}

module.exports = {
  createOrder,
  confirmOrder,
  activateUser,
  sendCoins,
};