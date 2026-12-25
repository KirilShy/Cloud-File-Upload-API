require('dotenv').config();

const authRequired = process.env.REQUIRE_AUTH !== 'false';
if (authRequired && !process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. Set it, or set REQUIRE_AUTH=false to run without authentication.');
  process.exit(1);
}

const app = require('./app');

const PORT = process.env.PORT || 4001;
app.listen(PORT, () => {
  console.log(`Cloud File Upload API on http://localhost:${PORT}`);
  console.log(`  auth:     ${authRequired ? 'required' : 'OFF, anyone can read and remove files'}`);
  console.log(`  database: ${process.env.DATABASE_URL ? 'configured' : 'none, files will not be listed'}`);
});
