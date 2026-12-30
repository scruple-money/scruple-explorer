import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { formatAddressBech32m, parseAddress } from '../src/lib/format.js';

const mode = process.argv.includes('--search') ? 'search' : 'pages';
const root = process.cwd();
const envFile = path.join(root, '.env');

function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index <= 0) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadDotEnv(envFile);

function fail(message) {
  throw new Error(message);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : null;
      server.close(() => (port ? resolve(port) : reject(new Error('Could not allocate a port'))));
    });
  });
}

const electrumUrl = (process.env.SCRUPLE_ELECTRUM_URL || '').trim();
const rpcUrl = process.env.SCRUPLE_RPC_URL || (electrumUrl ? '' : 'http://127.0.0.1:18332');
const explicitCookie = (process.env.SCRUPLE_COOKIE || '').trim();
let cookieFile = (process.env.SCRUPLE_COOKIE_FILE || '').trim();
if (!cookieFile && process.env.SCRUPLE_DATA_DIR) {
  cookieFile = path.join(process.env.SCRUPLE_DATA_DIR, '.cookie');
}
const resolvedCookieFile = cookieFile
  ? path.isAbsolute(cookieFile)
    ? cookieFile
    : path.resolve(root, cookieFile)
  : null;

let cookie = explicitCookie;
if (!cookie && resolvedCookieFile) {
  assert(fs.existsSync(resolvedCookieFile), `RPC cookie file not found: ${resolvedCookieFile}`);
  cookie = fs.readFileSync(resolvedCookieFile, 'utf8').trim();
}
assert(
  cookie || electrumUrl,
  'No backend configured. Set SCRUPLE_ELECTRUM_URL or SCRUPLE_COOKIE / SCRUPLE_COOKIE_FILE.'
);

assert(
  fs.existsSync(path.join(root, 'build', 'index.js')),
  'Production build missing. Run npm run build first.'
);

let child = null;
let logs = '';

async function startServer() {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(port),
    ORIGIN: origin
  };
  if (electrumUrl) env.SCRUPLE_ELECTRUM_URL = electrumUrl;
  if (rpcUrl) env.SCRUPLE_RPC_URL = rpcUrl;
  if (cookie) env.SCRUPLE_COOKIE = cookie;
  if (resolvedCookieFile) env.SCRUPLE_COOKIE_FILE = resolvedCookieFile;

  child = spawn(process.execPath, ['build/index.js'], {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.on('data', (data) => {
    logs += data.toString();
  });
  child.stderr.on('data', (data) => {
    logs += data.toString();
  });

  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) {
      fail(`Explorer server exited during startup.\n${logs}`);
    }
    try {
      const response = await fetch(`${origin}/api/info`, {
        signal: AbortSignal.timeout(1_000)
      });
      if (response.status === 200 || response.status === 502) {
        return origin;
      }
    } catch {
      // Server not listening yet.
    }
    await sleep(250);
  }
  fail(`Explorer server did not become ready.\n${logs}`);
}

async function get(origin, route, options = {}) {
  const response = await fetch(`${origin}${route}`, {
    redirect: options.redirect ?? 'follow',
    headers: { accept: options.accept ?? 'text/html,application/json' },
    signal: AbortSignal.timeout(20_000)
  });
  const text = await response.text();
  return {
    status: response.status,
    location: response.headers.get('location'),
    text
  };
}

async function getJson(origin, route) {
  const response = await get(origin, route, { redirect: 'follow', accept: 'application/json' });
  let body = null;
  try {
    body = JSON.parse(response.text);
  } catch {
    fail(`${route} did not return JSON (status ${response.status})`);
  }
  return { status: response.status, body };
}

function assertIncludes(text, needles, label) {
  for (const needle of needles) {
    assert(text.includes(needle), `${label} is missing ${JSON.stringify(needle)}`);
  }
}

function assertNoCookie(text, label) {
  if (!cookie) return;
  assert(!text.includes(cookie), `${label} leaked the RPC cookie into the response`);
}

async function runPages(origin) {
  const info = await getJson(origin, '/api/info');
  assert(info.status === 200, `GET /api/info returned ${info.status}: ${JSON.stringify(info.body)}`);
  assert(typeof info.body.height === 'number', '/api/info did not return a numeric height');
  assert(typeof info.body.network === 'string', '/api/info did not return a network');
  console.log(`ok - node info: ${info.body.network} height ${info.body.height}`);

  const dashboard = await getJson(origin, '/api/dashboard');
  assert(
    dashboard.status === 200,
    `GET /api/dashboard returned ${dashboard.status}: ${JSON.stringify(dashboard.body)}`
  );
  assert(!dashboard.body.error, `dashboard returned an error: ${dashboard.body.error}`);
  assert(Array.isArray(dashboard.body.blocks), 'dashboard did not return a block list');
  assert(dashboard.body.blocks.length > 0, 'dashboard returned no blocks');
  assert(
    dashboard.body.stats &&
      (dashboard.body.stats.latestWork === null ||
        typeof dashboard.body.stats.latestWork === 'string'),
    'dashboard work value was not serialized as a string'
  );
  assert(dashboard.body.mempoolStats, 'dashboard did not return mempool stats');
  assert(
    dashboard.body.chain &&
      Array.isArray(dashboard.body.chain.confirmedBlocks) &&
      dashboard.body.chain.confirmedBlocks.length > 0,
    'dashboard did not return confirmed block metrics'
  );
  assert(
    Array.isArray(dashboard.body.chain.pendingBlocks),
    'dashboard did not return projected pending blocks'
  );
  assert(
    dashboard.body.chain.confirmedBlocks.every(
      (block) =>
        typeof block.tx_count === 'number' &&
        typeof block.bytes === 'number' &&
        (block.fee_rate === null || typeof block.fee_rate === 'number')
    ),
    'confirmed block metrics are missing tx count, size, or fee rate'
  );
  console.log(`ok - dashboard API: ${dashboard.body.blocks.length} blocks`);

  const home = await get(origin, '/');
  assert(home.status === 200, `GET / returned ${home.status}`);
  assertIncludes(
    home.text,
    ['Scruple Explorer', 'Live chain', 'Pending', 'Confirmed', 'Fee rate'],
    'dashboard page'
  );
  assertNoCookie(home.text, 'dashboard page');
  console.log('ok - dashboard page rendered live data');

  const blocksPage = await get(origin, '/blocks');
  assert(blocksPage.status === 200, `GET /blocks returned ${blocksPage.status}`);
  assertIncludes(blocksPage.text, ['Blocks', 'Block window', 'Latest'], 'blocks page');
  assertNoCookie(blocksPage.text, 'blocks page');
  console.log('ok - blocks page rendered');

  const height = Math.max(0, Number(info.body.height));
  const block = await getJson(origin, `/api/block/${height}`);
  assert(
    block.status === 200,
    `GET /api/block/${height} returned ${block.status}: ${JSON.stringify(block.body)}`
  );
  assert(block.body.block?.hash, 'block API did not return a hash');
  assert(block.body.meta?.height === height, 'block API returned the wrong height');
  console.log(`ok - block API: height ${height}`);

  const blockPage = await get(origin, `/block/${height}`);
  assert(blockPage.status === 200, `GET /block/${height} returned ${blockPage.status}`);
  assertIncludes(blockPage.text, ['Block #', 'Transactions', 'Block header'], 'block page');
  assertNoCookie(blockPage.text, 'block page');
  console.log('ok - block page rendered');

  const mempool = await getJson(origin, '/api/mempool');
  assert(mempool.status === 200, `GET /api/mempool returned ${mempool.status}`);
  assert(typeof mempool.body.count === 'number', 'mempool API did not return a count');

  const txid =
    process.env.SCRUPLE_TEST_TXID ||
    mempool.body.txs?.[0]?.txid ||
    block.body.block?.txs?.find((tx) => !tx.is_coinbase)?.txid ||
    block.body.block?.txids?.[0];

  assert(txid, 'Could not determine a transaction ID for verification');

  const tx = await getJson(origin, `/api/tx/${txid}`);
  assert(
    tx.status === 200,
    `GET /api/tx/${txid} returned ${tx.status}: ${JSON.stringify(tx.body)}`
  );
  assert(tx.body.tx?.txid === txid, 'transaction API returned the wrong txid');
  console.log(`ok - transaction API: ${txid.slice(0, 12)}…`);

  const txPage = await get(origin, `/tx/${txid}`);
  assert(txPage.status === 200, `GET /tx/${txid} returned ${txPage.status}`);
  assertIncludes(txPage.text, ['Transaction', 'Inputs', 'Outputs'], 'transaction page');
  assertNoCookie(txPage.text, 'transaction page');
  console.log('ok - transaction page rendered');

  const address =
    process.env.SCRUPLE_TEST_ADDRESS ||
    block.body.meta?.miner ||
    block.body.block?.txs?.flatMap((txItem) => txItem.outputs ?? []).find((output) => output.address)
      ?.address;

  assert(address, 'Could not determine an address for verification (use a decoded block or SCRUPLE_TEST_ADDRESS)');

  const addressResult = await getJson(origin, `/api/address/${encodeURIComponent(address)}`);
  assert(
    addressResult.status === 200,
    `GET /api/address returned ${addressResult.status}: ${JSON.stringify(addressResult.body)}`
  );
  assert(typeof addressResult.body.balance === 'string', 'address API did not return a balance');
  console.log(`ok - address API: ${address.slice(0, 16)}…`);

  const addressPage = await get(origin, `/address/${encodeURIComponent(address)}`);
  assert(addressPage.status === 200, `GET /address returned ${addressPage.status}`);
  assertIncludes(
    addressPage.text,
    ['Mature balance', 'Immature balance', 'Unspent outputs', 'Transaction history', 'QR code for address'],
    'address page'
  );
  assertNoCookie(addressPage.text, 'address page');
  console.log('ok - address page rendered');

  const mempoolPage = await get(origin, '/mempool');
  assert(mempoolPage.status === 200, `GET /mempool returned ${mempoolPage.status}`);
  assertIncludes(mempoolPage.text, ['Mempool', 'Pending transactions', 'Fee distribution'], 'mempool page');
  assertNoCookie(mempoolPage.text, 'mempool page');
  console.log('ok - mempool page rendered');

  const analyticsApi = await getJson(origin, '/api/analytics?range=all');
  assert(
    analyticsApi.status === 200,
    `GET /api/analytics returned ${analyticsApi.status}: ${JSON.stringify(analyticsApi.body)}`
  );
  assert(analyticsApi.body.chain && Array.isArray(analyticsApi.body.chain.points), 'analytics API missing chain points');
  assert(analyticsApi.body.nodes && analyticsApi.body.nodes.summary, 'analytics API missing node summary');
  assert(analyticsApi.body.richList && Array.isArray(analyticsApi.body.richList.entries), 'analytics API missing rich list');
  assert(analyticsApi.body.mining && analyticsApi.body.mining.summary, 'analytics API missing mining analytics');
  console.log(
    `ok - analytics API: ${analyticsApi.body.chain.summary.blockCount} blocks, ${analyticsApi.body.nodes.summary.reachableCount}/${analyticsApi.body.nodes.summary.totalKnown} nodes`
  );

  const analyticsPage = await get(origin, '/analytics');
  assert(analyticsPage.status === 200, `GET /analytics returned ${analyticsPage.status}`);
  assertIncludes(
    analyticsPage.text,
    ['Network Activity', 'Transactions / Second', 'Hashrate Over Time', 'Mining Fee Rate', 'Mining &amp; Pools', 'Rich List', 'Geography of Nodes'],
    'analytics page'
  );
  assertNoCookie(analyticsPage.text, 'analytics page');
  console.log('ok - analytics page rendered');

  const aboutPage = await get(origin, '/about');
  assert(aboutPage.status === 200, `GET /about returned ${aboutPage.status}`);
  assertIncludes(
    aboutPage.text,
    ['Scruple Explorer', 'Run the explorer', 'JSON API', 'cookie'],
    'about page'
  );
  assertNoCookie(aboutPage.text, 'about page');
  console.log('ok - about page rendered');

  console.log('page verification passed');
}

async function runSearch(origin) {
  const info = await getJson(origin, '/api/info');
  assert(info.status === 200, `GET /api/info returned ${info.status}`);
  const height = Math.max(0, Number(info.body.height));

  const block = await getJson(origin, `/api/block/${height}`);
  assert(block.status === 200, `GET /api/block/${height} returned ${block.status}`);

  const mempool = await getJson(origin, '/api/mempool');
  assert(mempool.status === 200, `GET /api/mempool returned ${mempool.status}`);

  const txid =
    process.env.SCRUPLE_TEST_TXID ||
    mempool.body.txs?.[0]?.txid ||
    block.body.block?.txs?.find((tx) => !tx.is_coinbase)?.txid ||
    block.body.block?.txids?.[0];
  assert(txid, 'Could not determine a transaction ID for search verification');

  const address =
    process.env.SCRUPLE_TEST_ADDRESS ||
    block.body.meta?.miner ||
    block.body.block?.txs?.flatMap((txItem) => txItem.outputs ?? []).find((output) => output.address)
      ?.address;
  assert(address, 'Could not determine an address for search verification');

  const blockSearch = await get(origin, `/search?q=${height}`, { redirect: 'manual' });
  assert(blockSearch.status === 303, `height search returned ${blockSearch.status}`);
  assert(
    blockSearch.location === `/block/${height}`,
    `height search redirected to ${blockSearch.location}, expected /block/${height}`
  );
  console.log(`ok - search height -> /block/${height}`);

  const txSearch = await get(origin, `/search?q=${txid}`, { redirect: 'manual' });
  assert(txSearch.status === 303, `txid search returned ${txSearch.status}`);
  assert(
    txSearch.location === `/tx/${txid}`,
    `txid search redirected to ${txSearch.location}, expected /tx/${txid}`
  );
  console.log('ok - search txid -> /tx/…');

  const addressSearch = await get(origin, `/search?q=${encodeURIComponent(address)}`, {
    redirect: 'manual'
  });
  assert(addressSearch.status === 303, `address search returned ${addressSearch.status}`);
  assert(
    decodeURIComponent(addressSearch.location ?? '') === `/address/${address}`,
    `address search redirected to ${addressSearch.location}, expected /address/${address}`
  );
  console.log('ok - search address -> /address/…');

  const parsedAddress = parseAddress(address);
  const bech32mAddress =
    parsedAddress && info.body.network
      ? formatAddressBech32m(info.body.network, parsedAddress.version, parsedAddress.hash)
      : null;
  if (bech32mAddress) {
    const bech32mSearch = await get(origin, `/search?q=${encodeURIComponent(bech32mAddress)}`, {
      redirect: 'manual'
    });
    assert(bech32mSearch.status === 303, `bech32m search returned ${bech32mSearch.status}`);
    assert(
      decodeURIComponent(bech32mSearch.location ?? '') === `/address/${bech32mAddress}`,
      `bech32m search redirected to ${bech32mSearch.location}, expected /address/${bech32mAddress}`
    );
    const bech32mApi = await getJson(origin, `/api/address/${encodeURIComponent(bech32mAddress)}`);
    assert(
      bech32mApi.status === 200 && bech32mApi.body.address === bech32mAddress,
      `GET /api/address/${bech32mAddress} failed: ${bech32mApi.status}`
    );
    console.log('ok - search & API bech32m address -> /address/…');
  }

  const apiSearch = await getJson(origin, `/api/search?q=${height}`);
  assert(apiSearch.status === 200, `GET /api/search returned ${apiSearch.status}`);
  assert(apiSearch.body.type === 'block', 'search API did not resolve a block height');
  assert(apiSearch.body.href === `/block/${height}`, 'search API returned the wrong href');
  console.log('ok - search API resolved a block');

  const noMatch = await get(origin, '/search?q=zz-no-such-identifier-424242');
  assert(noMatch.status === 200, `unknown search returned ${noMatch.status}`);
  assertIncludes(noMatch.text, ['No match', 'Try a block height'], 'unknown search page');
  assertNoCookie(noMatch.text, 'unknown search page');
  console.log('ok - unknown search rendered a no-match page');

  console.log('search verification passed');
}

let origin;
try {
  origin = await startServer();
  if (mode === 'search') {
    await runSearch(origin);
  } else {
    await runPages(origin);
  }
} catch (error) {
  console.error(`FAIL: ${error?.message ?? String(error)}`);
  if (logs) console.error(logs);
  process.exitCode = 1;
} finally {
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    await sleep(200);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
}
