const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');

const safety = import('../lib/api-safety.mjs');
const policy = import('../lib/admin-policy.mjs');
const uploadSafety = import('../lib/upload-safety.mjs');
const allowed = 'fixture-admin@example.invalid';
const fixtureId = '0123456789abcdef01234567';

function response() {
  return {
    code: 200, body: undefined, headers: {},
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
    setHeader(name, value) { this.headers[name] = value; },
  };
}

async function routeModule(file, mocks) {
  const ctx = vm.createContext({ console, Buffer, URL, process: { env: {} } });
  const mod = new vm.SourceTextModule(readFileSync(file, 'utf8'), { context: ctx });
  await mod.link(async spec => {
    if (!Object.hasOwn(mocks, spec)) throw Error('Unexpected dependency: ' + spec);
    const exports = mocks[spec];
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const key of Object.keys(exports)) this.setExport(key, exports[key]);
    }, { context: ctx });
  });
  await mod.evaluate();
  return mod.namespace;
}

function businessMocks(allowed, calls) {
  const noCall = () => { throw Error('Unexpected business operation'); };
  return {
    '@/pages/api/auth/[...nextauth]': { isAdminRequest: async (_req, res) => {
      calls.push('auth');
      if (!allowed) res.status(403).json({ message: 'Access denied' });
      return allowed;
    }},
    '@/lib/mongoose': { mongooseConnect: async () => { calls.push('db'); } },
    '@/models/Product': { Product: { find: async () => { calls.push('products'); return [{ _id: fixtureId }]; },
      findOne: async () => { calls.push('product'); return { _id: fixtureId }; },
      updateOne: noCall, deleteOne: noCall, create: noCall } },
    '@/models/Category': { Category: { find: noCall, updateOne: noCall, deleteOne: noCall, create: noCall } },
    '@/models/Order': { Order: { find: noCall } },
  };
}

test('admin policy fails closed unless exact configured email matches', async () => {
  const { isAdminEmail, canGoogleSignIn } = await policy;
  assert.equal(isAdminEmail(allowed, ''), false);
  assert.equal(isAdminEmail(allowed, 'not an email'), false);
  assert.equal(isAdminEmail('other@example.invalid', allowed), false);
  assert.equal(isAdminEmail('FIXTURE-ADMIN@example.invalid', ' other@example.invalid, ' + allowed), true);
  const verified = { user: {email: allowed}, account: {provider: 'google'}, profile: {email: allowed, email_verified: true} };
  assert.equal(canGoogleSignIn(verified, allowed), true);
  assert.equal(canGoogleSignIn({...verified, profile: {...verified.profile, email_verified: false}}, allowed), false);
  assert.equal(canGoogleSignIn({...verified, profile: {...verified.profile, email: 'other@example.invalid'}}, allowed), false);
  assert.equal(canGoogleSignIn({...verified, account: {provider: 'other'}}, allowed), false);
});

test('actual admin guard returns denial status and a false result without throwing', async () => {
  const { createAdminGuard, isAdminEmail } = await policy;
  const authorized = email => isAdminEmail(email, allowed);
  for (const [session, code] of [[null,401],[{user:{email:'other@example.invalid'}},403]]) {
    const res = response();
    assert.equal(await createAdminGuard(async () => session, authorized)({},res), false);
    assert.equal(res.code, code);
  }
  const unavailable = response();
  assert.equal(await createAdminGuard(async () => { throw Error('synthetic internal detail'); }, authorized)({}, unavailable), false);
  assert.equal(unavailable.code, 503);
  assert.doesNotMatch(JSON.stringify(unavailable.body), /synthetic internal detail/);
  const ok = response();
  assert.equal(await createAdminGuard(async () => ({user:{email:allowed}}), authorized)({},ok), true);
  assert.equal(ok.body, undefined);
});

test('NextAuth callbacks expose an administrator flag while rejecting unverified sign-in', async () => {
  const p = await policy;
  const auth = await routeModule('pages/api/auth/[...nextauth].js', {
    'next-auth': { default: () => () => {}, getServerSession: async () => ({user:{email:allowed}}) },
    'next-auth/providers/google': { default: () => ({}) },
    '@next-auth/mongodb-adapter': { MongoDBAdapter: () => ({}) },
    '@/lib/mongodb': { default: Promise.resolve({}) },
    '@/lib/admin-policy.mjs': {
      canGoogleSignIn: params => p.canGoogleSignIn(params, allowed),
      isAdminEmail: email => p.isAdminEmail(email, allowed),
      createAdminGuard: getSession => p.createAdminGuard(getSession, email => p.isAdminEmail(email, allowed)),
    },
  });
  const cb = auth.authOptions.callbacks;
  const input = { user:{email:allowed}, account:{provider:'google'}, profile:{email:allowed,email_verified:true} };
  assert.equal(cb.signIn(input), true);
  assert.equal(cb.signIn({...input,profile:{...input.profile,email_verified:false}}), false);
  assert.equal(cb.session({session:{user:{email:'other@example.invalid'}}}).user.isAdmin, false);
  assert.equal(cb.session({session:{user:{email:allowed}}}).user.isAdmin, true);
  assert.equal(await auth.isAdminRequest({}, response()), true);
});

test('all business routes terminate denied requests before DB calls', async () => {
  for (const name of ['products','categories','orders']) {
    const calls = [];
    const route = await routeModule('pages/api/' + name + '.js', {
      ...businessMocks(false,calls), '@/lib/api-safety.mjs': await safety,
    });
    const res = response();
    await route.default({method:'GET',query:{}},res);
    assert.equal(res.code,403);
    assert.deepEqual(calls,['auth']);
  }
});

test('unsupported business methods do not authenticate or call the database', async () => {
  for (const name of ['products','categories','orders']) {
    const calls = [];
    const route = await routeModule('pages/api/' + name + '.js', {
      ...businessMocks(true,calls), '@/lib/api-safety.mjs': await safety,
    });
    const res = response();
    await route.default({method:'PATCH',query:{}},res);
    assert.equal(res.code,405);
    assert.ok(Array.from(res.headers.Allow).includes('GET'));
    assert.deepEqual(calls,[]);
  }
});

test('malformed Mongo identifiers and non-object bodies are rejected before DB calls', async () => {
  for (const [name,req] of [
    ['products',{method:'GET', query:{id:['bad','bad']}}],
    ['products',{method:'DELETE', query:{id:{invalid:true}}}],
    ['products',{method:'PUT', body:{_id:'short'}}],
    ['products',{method:'POST', body:[]}],
    ['categories',{method:'DELETE', query:{_id:{invalid:true}}}],
    ['categories',{method:'PUT', body:{_id:[]}}],
    ['categories',{method:'POST', body:{parentCategory:'short'}}],
  ]) {
    const calls = [];
    const route = await routeModule('pages/api/' + name + '.js', {
      ...businessMocks(true,calls), '@/lib/api-safety.mjs': await safety,
    });
    const res = response();
    await route.default(req,res);
    assert.equal(res.code,400);
    assert.deepEqual(calls,['auth']);
  }
});

test('authorized product lookup still reaches the database and model', async () => {
  const calls = [];
  const route = await routeModule('pages/api/products.js', {
    ...businessMocks(true,calls), '@/lib/api-safety.mjs': await safety,
  });
  const res = response();
  await route.default({method:'GET',query:{id:fixtureId}},res);
  assert.equal(res.code,200);
  assert.equal(res.body._id,fixtureId);
  assert.deepEqual(calls,['auth','db','product']);
});

test('authorized categories and orders still return their existing list data', async () => {
  for (const name of ['categories','orders']) {
    const calls = [];
    const mocks = businessMocks(true,calls);
    mocks['@/models/Category'] = { Category: { find() { calls.push('category'); return { populate: async () => [{ _id: fixtureId }] }; } } };
    mocks['@/models/Order'] = { Order: { find() { calls.push('order'); return { sort: async () => [{ _id: fixtureId }] }; } } };
    const route = await routeModule('pages/api/' + name + '.js', {
      ...mocks, '@/lib/api-safety.mjs': await safety,
    });
    const res = response();
    await route.default({method:'GET',query:{}},res);
    assert.equal(res.code,200);
    assert.equal(res.body[0]._id,fixtureId);
    assert.deepEqual(calls,['auth','db',name === 'categories' ? 'category' : 'order']);
  }
});

test('storage configuration has no fallback and rejects unsafe public URL', async () => {
  const { getStorageConfig } = await uploadSafety;
  const env = { S3_BUCKET:'fixture-bucket', S3_REGION:'eu-west-1', S3_PUBLIC_BASE_URL:'https://cdn.example.invalid/images/' };
  assert.equal(getStorageConfig({}),null);
  assert.equal(getStorageConfig({...env,S3_PUBLIC_BASE_URL:'http://example.invalid'}),null);
  assert.equal(getStorageConfig({...env,S3_ACCESS_KEY:'fixture'}),null);
  assert.equal(getStorageConfig({...env,S3_PUBLIC_BASE_URL:'https://example.invalid/?x=y'}),null);
  assert.equal(getStorageConfig(env).publicBaseUrl,'https://cdn.example.invalid/images');
  assert.equal(getStorageConfig(env).credentials,undefined);
});

const fixturePng = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);

test('file signature check accepts intended image types without relying on name', async () => {
  const { detectImage } = await uploadSafety;
  assert.equal(detectImage(fixturePng).type,'image/png');
  assert.equal(detectImage(Buffer.from([0xff,0xd8,0xff])).type,'image/jpeg');
  assert.equal(detectImage(Buffer.from('RIFF0000WEBP')).type,'image/webp');
  assert.equal(detectImage(Buffer.from('<svg/>')),null);
  assert.equal(detectImage(Buffer.from('<html>fixture</html>')),null);
});

async function uploadRoute(options = {}) {
  const { getStorageConfig, ...helpers } = await uploadSafety;
  const calls = [];
  const commands = [];
  const directory = '/tmp/fixture-only';
  const buffer = options.buffer || fixturePng;
  const storage = { bucket:'fixture-bucket', region:'eu-west-1', publicBaseUrl:'https://cdn.example.invalid/images' };
  const route = await routeModule('pages/api/upload.js', {
    'multiparty': { default: { Form: class {
      constructor(config) { calls.push('form'); assert.equal(config.maxFilesSize, helpers.MAX_UPLOAD_BYTES); }
      parse(_req, callback) {
        if (options.parseError) return callback({statusCode:413});
        callback(null, {}, {file:[{path:directory + '/file',size:buffer.length,originalFilename:'fixture.html'}]});
      }
    }}},
    '@aws-sdk/client-s3': {
      S3Client: class {
        constructor(c) { calls.push('s3'); assert.equal(c.region,'eu-west-1'); }
        async send(cmd) { commands.push(cmd.input); if (options.s3Error) throw Error('synthetic internal detail'); }
        destroy() { calls.push('destroy'); }
      },
      PutObjectCommand: class { constructor(input) { this.input = input; } },
    },
    'node:fs/promises': { mkdtemp: async () => { calls.push('temp'); return directory; },
      readFile: async () => buffer, rm: async path => { assert.equal(path,directory); calls.push('cleanup'); } },
    'node:os': { tmpdir: () => '/tmp' },
    'node:path': { join: require('node:path').join, dirname: require('node:path').dirname },
    'node:crypto': { randomUUID: () => '00000000-0000-4000-8000-000000000000' },
    '@/pages/api/auth/[...nextauth]': { isAdminRequest: async (_req,res) => {
      calls.push('auth');
      if (options.deny) { res.status(403).json({message:'Access denied'}); return false; }
      return true;
    }},
    '@/lib/api-safety.mjs': await safety,
    '@/lib/upload-safety.mjs': { ...helpers, getStorageConfig: () => {
      calls.push('config'); return options.unconfigured ? null : storage;
    }},
  });
  return { handle:route.default,calls,commands };
}

test('upload rejects unsupported/unauthorized/unconfigured requests before parsing or storage', async () => {
  let {handle,calls} = await uploadRoute();
  let res = response(); await handle({method:'GET'},res);
  assert.equal(res.code,405); assert.deepEqual(calls,[]);
  ({handle,calls} = await uploadRoute({deny:true}));
  res = response(); await handle({method:'POST'},res);
  assert.equal(res.code,403); assert.deepEqual(calls,['auth']);
  ({handle,calls} = await uploadRoute({unconfigured:true}));
  res = response(); await handle({method:'POST'},res);
  assert.equal(res.code,503); assert.deepEqual(calls,['auth','config']);
});

test('spoofed file and oversize parse error do not upload; both clean temporary files', async () => {
  for (const [opts,code] of [[{buffer:Buffer.from('<html>fixture</html>')},415],[{parseError:true},413]]) {
    const {handle,calls,commands} = await uploadRoute(opts);
    const res = response(); await handle({method:'POST'},res);
    assert.equal(res.code,code);
    assert.equal(commands.length,0);
    assert.ok(calls.includes('cleanup'));
  }
});

test('valid upload uses configured destination, server key and detected type with no public ACL', async () => {
  const {handle,calls,commands} = await uploadRoute();
  const res = response(); await handle({method:'POST'},res);
  assert.equal(res.code,200);
  assert.equal(commands.length,1);
  assert.equal(commands[0].Bucket,'fixture-bucket');
  assert.match(commands[0].Key,/\.png$/);
  assert.equal(commands[0].ContentType,'image/png');
  assert.equal(commands[0].ACL,undefined);
  assert.equal(res.body.links[0],'https://cdn.example.invalid/images/00000000-0000-4000-8000-000000000000.png');
  assert.ok(calls.includes('cleanup'));
  assert.ok(calls.includes('destroy'));
});

test('storage error returns generic response with cleanup', async () => {
  const {handle,calls} = await uploadRoute({s3Error:true});
  const res = response(); await handle({method:'POST'},res);
  assert.equal(res.code,502);
  assert.doesNotMatch(JSON.stringify(res.body),/synthetic internal detail/);
  assert.ok(calls.includes('cleanup'));
});
