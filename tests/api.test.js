// S3 is replaced by a stub that records commands. Signing a URL is pure computation, so that runs for real.
// With DATABASE_URL set, the metadata test runs too.
Object.assign(process.env, {
  AWS_REGION: 'eu-west-1',
  AWS_BUCKET_NAME: 'test-bucket',
  AWS_ACCESS_KEY_ID: 'test',
  AWS_SECRET_ACCESS_KEY: 'test',
  JWT_SECRET: 'test-secret',
  MAX_FILE_SIZE_MB: '1',
  REQUIRE_AUTH: '',
});

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { after, before, beforeEach, test } = require('node:test');
const jwt = require('jsonwebtoken');
const client = require('../src/config/aws');
const db = require('../src/config/db');
const app = require('../src/app');

let server, base, sent;
const token = jwt.sign({ id: 'tester' }, 'test-secret');
const id = '3f2a1b4c-1111-4222-8333-444455556666.pdf';

const call = (method, path, { auth = `Bearer ${token}`, ...init } = {}) =>
  fetch(base + path, { ...init, method, headers: { ...init.headers, ...(auth && { Authorization: auth }) } });

const upload = (bytes, type, fields = {}) => {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  body.set('file', new Blob([bytes], { type }), 'scan.pdf');
  return call('POST', '/files/upload', { body });
};

before(async () => {
  client.send = async (command) => { sent.push(command); return {}; };
  if (db) await db.query(readFileSync(join(__dirname, '../src/db/schema.sql'), 'utf8'));
  await new Promise((done) => { server = app.listen(0, done); });
  base = `http://localhost:${server.address().port}/api`;
});
beforeEach(() => { sent = []; });
after(async () => { server.close(); await db?.end(); });

test('without a valid token every file route answers 401 and S3 is not touched', async () => {
  const unsigned = jwt.sign({ id: 'x' }, '', { algorithm: 'none' });
  const routes = [['GET', '/files'], ['GET', `/files/${id}`], ['POST', '/files/upload'], ['POST', '/files/presign'], ['DELETE', `/files/${id}`]];
  for (const auth of [null, 'Bearer nonsense', `Bearer ${unsigned}`]) {
    for (const [method, path] of routes) {
      assert.equal((await call(method, path, { auth })).status, 401, `${method} ${path}`);
    }
  }
  assert.equal(sent.length, 0);
});

test('an upload goes to S3 encrypted and comes back as a signed link', async () => {
  const res = await upload('hello', 'application/pdf');
  const data = await res.json();
  assert.equal(res.status, 201);
  assert.equal(sent[0].input.ServerSideEncryption, 'AES256');
  assert.equal(sent[0].input.Key, `uploads/${data.fileId}`);
  assert.match(data.fileUrl, /X-Amz-Signature=/);
});

test('a wrong type, an oversized file and a made-up id are refused before S3', async () => {
  assert.equal((await upload('x', 'application/x-msdownload')).status, 415);
  assert.equal((await upload(new Uint8Array(1024 * 1024 + 1), 'application/pdf')).status, 413);
  assert.equal((await call('GET', '/files/..%2Fsecret')).status, 400);
  assert.equal((await call('POST', '/files/presign')).status, 400);
  assert.equal(sent.length, 0);
});

test('files can be listed by context and ref_id', { skip: !db && 'needs DATABASE_URL' }, async () => {
  const context = `ticket-${randomUUID()}`;
  await upload('a', 'application/pdf', { context, ref_id: '42' });
  await upload('b', 'application/pdf', { context, ref_id: '43' });
  const list = async (query) => (await call('GET', `/files?${query}`)).json();
  assert.equal((await list(`context=${context}`)).total, 2);
  const one = await list(`context=${context}&ref_id=42`);
  assert.equal(one.total, 1);
  assert.equal(one.files[0].refId, '42');
});
