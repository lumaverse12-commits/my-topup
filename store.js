const users = new Map();
const sessions = new Map();
const orders = new Map();
const ledger = [];
const activations = [];

const PACKAGES = [
  { id: "pkg_5m", label: "5 Million", short: "5m", coins: 5_000_000 },
  { id: "pkg_10m", label: "10 Million", short: "10m", coins: 10_000_000 },
  { id: "pkg_100m", label: "100 Million", short: "100m", coins: 100_000_000 },
  { id: "pkg_1000m", label: "1000 Million", short: "1000m", coins: 1_000_000_000 },
];

function parseCoinValue(rawValue) {
  if (typeof rawValue === "number") {
    return Number.isFinite(rawValue) ? rawValue : NaN;
  }

  if (typeof rawValue === "string") {
    const cleaned = rawValue.trim().toLowerCase().replace(/,/g, "");
    if (!cleaned) return NaN;

    const byPackage = PACKAGES.find(
      (p) => p.id === cleaned || p.short === cleaned
    );
    if (byPackage) return byPackage.coins;

    const match = cleaned.match(/^(\d+(?:\.\d+)?)([kmb])?$/);
    if (!match) return NaN;

    const num = Number(match[1]);
    if (!Number.isFinite(num)) return NaN;

    const unit = match[2];
    if (unit === "k") return num * 1_000;
    if (unit === "m") return num * 1_000_000;
    if (unit === "b") return num * 1_000_000_000;
    return num;
  }

  return NaN;
}

function getOrCreateUser(mainUserId) {
  const key = String(mainUserId).trim();
  if (!users.has(key)) {
    users.set(key, {
      main_user_id: key,
      coin_balance: 0,
      status: "INACTIVE",
      activated_at: null,
      payment_method: null,
      payment_ref: null,
      created_at: Date.now(),
    });
  }
  return users.get(key);
}

function recordLedger(entry) {
  const record = {
    id: `led_${Date.now()}_${ledger.length + 1}`,
    timestamp: Date.now(),
    ...entry,
  };
  ledger.push(record);
  return record;
}

function recordActivation(entry) {
  const record = {
    id: `act_${Date.now()}_${activations.length + 1}`,
    timestamp: Date.now(),
    ...entry,
  };
  activations.push(record);
  return record;
}

module.exports = {
  users,
  sessions,
  orders,
  ledger,
  activations,
  PACKAGES,
  parseCoinValue,
  getOrCreateUser,
  recordLedger,
  recordActivation,
};