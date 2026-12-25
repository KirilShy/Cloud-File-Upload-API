const jwt = require('jsonwebtoken');

// Every request needs a valid Bearer JWT. Only REQUIRE_AUTH=false turns this off, for local use.
module.exports = (req, res, next) => {
  if (process.env.REQUIRE_AUTH === 'false') return next();

  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authorization header missing or malformed' });
  }

  try {
    req.user = jwt.verify(auth.split(' ')[1], process.env.JWT_SECRET, { algorithms: ['HS256'] });
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
};
