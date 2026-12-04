const { sessions } = require("./store");

function requireAuth(req, res, next) {
  const authHeader = req.headers["authorization"] || "";
  const parts = authHeader.split(" ");

  if (parts.length !== 2 || parts[0] !== "Bearer" || !parts[1].trim()) {
    return res.status(401).json({
      code: 401,
      message: "Missing or invalid Bearer token",
      data: null,
    });
  }

  const token = parts[1].trim();
  const session = sessions.get(token);

  if (!session) {
    return res.status(401).json({
      code: 401,
      message: "Session expired or invalid token",
      data: null,
    });
  }

  req.token = token;
  req.session = session;
  return next();
}

module.exports = { requireAuth };