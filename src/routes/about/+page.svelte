<script>
  import HashLink from '$lib/components/HashLink.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import { live } from '$lib/live.svelte.js';
  import { withBase } from '$lib/paths.js';
  import { formatCount, formatXsl } from '$lib/format.js';

  let { data } = $props();

  let info = $derived(live.info ?? data.info);
  let config = $derived(data.config);
</script>

<SeoHead
  title="About — Scruple Explorer"
  description="About Scruple Explorer: self-hosted block explorer for the Scruple (XSL / ℈) post-quantum UTXO blockchain with live node telemetry and server-side JSON-RPC."
  path={withBase('/about')}
/>

<section class="container section">
  <div class="eyebrow">About · XSL / ℈</div>
  <h1 class="mt-2">Scruple Explorer</h1>
  <p class="lede mt-2">
    A self-hosted block explorer for the Scruple post-quantum UTXO node. It talks to the
    node's local JSON-RPC through a server-side proxy, so the RPC cookie stays on the server
    and never reaches the browser.
  </p>

  <div class="grid-2 mt-3">
    <div class="panel">
      <div class="panel-head">
        <div class="panel-title"><span class="dot"></span> Connection</div>
        <span class="badge {info ? 'green' : 'red'}">{info ? 'connected' : 'offline'}</span>
      </div>
      <div class="panel-body">
        <dl class="kv-grid">
          <div class="kv"><dt>Backend mode</dt><dd>{config.backend ?? 'rpc'}</dd></div>
          <div class="kv"><dt>Electrum server</dt><dd>{config.electrumUrl ?? 'disabled'}</dd></div>
          {#if info?.electrum}
            <div class="kv"><dt>Electrum version</dt><dd>{info.electrum.server_version} (v{info.electrum.protocol})</dd></div>
            <div class="kv"><dt>Electrum sync</dt><dd>{info.electrum.synced ? 'synced' : info.electrum.status} ({formatCount(info.electrum.indexed_height)}/{formatCount(info.electrum.node_height)})</dd></div>
          {/if}
          <div class="kv wide"><dt>RPC endpoint</dt><dd>{config.rpcUrl ?? 'disabled (Electrum-only)'}</dd></div>
          <div class="kv"><dt>Cookie source</dt><dd>{config.cookieSource}</dd></div>
          <div class="kv"><dt>Network</dt><dd>{info?.network ?? '—'}</dd></div>
          <div class="kv"><dt>Height</dt><dd>{info ? formatCount(info.height) : '—'}</dd></div>
          <div class="kv"><dt>Tx index</dt><dd>{info?.txindex ? (info?.electrum ? 'enabled (Electrum)' : 'enabled') : 'disabled'}</dd></div>
          <div class="kv"><dt>Peers</dt><dd>{info && info.connected_peers != null ? formatCount(info.connected_peers) : '—'}</dd></div>
          <div class="kv"><dt>Active DSProofs</dt><dd>{info ? formatCount(info.dsproof_count ?? 0) : '—'}</dd></div>
          <div class="kv wide"><dt>Tip hash</dt><dd>{#if info}<HashLink value={info.tip_hash} kind="block" full />{:else}—{/if}</dd></div>
        </dl>
        {#if data.error}
          <p class="warning mt-2">{data.error}</p>
        {/if}
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div class="panel-title"><span class="dot"></span> Units and policy</div>
      </div>
      <div class="panel-body">
        <dl class="kv-grid">
          <div class="kv"><dt>Ticker</dt><dd>XSL · ℈</dd></div>
          <div class="kv"><dt>Base unit</dt><dd>grains</dd></div>
          <div class="kv"><dt>Grains per XSL</dt><dd>100,000,000</dd></div>
          <div class="kv"><dt>Block subsidy</dt><dd>{formatXsl(info?.block_reward ?? 100_000_000)}</dd></div>
          <div class="kv"><dt>Dust floor</dt><dd>{formatXsl(info?.dust_floor ?? 100_000)}</dd></div>
          <div class="kv"><dt>Target block time</dt><dd>300 seconds</dd></div>
          <div class="kv"><dt>Relay floor</dt><dd>1 grain / byte</dd></div>
          <div class="kv"><dt>Mempool cap</dt><dd>50,000,000 bytes</dd></div>
        </dl>
        <p class="tiny muted mt-2">
          Fees and fee rates in this explorer are denominated in grains. 1 grain is
          0.00000001 XSL. Fee estimates are simple percentiles of the local mempool.
        </p>
      </div>
    </div>
  </div>

  <div class="panel mt-3">
    <div class="panel-head">
      <div class="panel-title"><span class="dot"></span> Run the explorer</div>
    </div>
    <div class="panel-body">
      <p class="small">
        Point the explorer at a running node. The node must be started with its JSON-RPC bound
        to localhost and, for indexed confirmed-transaction lookups, with
        <code>--txindex</code>.
      </p>
      <pre class="code mt-2">scruple node \
  --network mainnet \
  --data-dir ./mainnet-data \
  --rpc 127.0.0.1:18332 \
  --txindex</pre>
      <p class="small mt-2">
        Then configure the explorer's <code>.env</code>:
      </p>
      <pre class="code mt-2">SCRUPLE_ELECTRUM_URL=http://127.0.0.1:50001
SCRUPLE_RPC_URL=http://127.0.0.1:18332
SCRUPLE_COOKIE_FILE=../scruple/mainnet-data/.cookie

npm install
npm run dev</pre>
      <p class="small mt-2">
        For production, build the adapter-node server and run it behind a reverse proxy:
      </p>
      <pre class="code mt-2">npm run build
PORT=3000 node build/index.js</pre>
      <p class="tiny muted mt-2">
        Alternatively set <code>SCRUPLE_COOKIE</code> to the 64-hex cookie value, or
        <code>SCRUPLE_DATA_DIR</code> to the node data directory. Relative cookie paths resolve
        from the explorer's working directory.
      </p>
    </div>
  </div>

  <div class="grid-3 mt-3">
    <div class="panel">
      <div class="panel-head">
        <div class="panel-title"><span class="dot"></span> Privacy</div>
      </div>
      <div class="panel-body">
        <p class="small muted">
          The browser only talks to this explorer. Every node RPC request is made by the
          SvelteKit server, which reads <code>&lt;data-dir&gt;/.cookie</code> and sends it in the
          <code>X-Scruple-Cookie</code> header. The cookie is never serialized into page data or
          API responses.
        </p>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div class="panel-title"><span class="dot"></span> Requirements</div>
      </div>
      <div class="panel-body">
        <ul class="list small muted">
          <li>A running Scruple node with local JSON-RPC.</li>
          <li>The node's <code>.cookie</code> file, readable by the explorer process.</li>
          <li><code>--txindex</code> for fast confirmed-tx lookups (otherwise recent blocks are scanned).</li>
          <li>An unpruned node for complete block and address history.</li>
        </ul>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div class="panel-title"><span class="dot"></span> Limitations</div>
      </div>
      <div class="panel-body">
        <ul class="list small muted">
          <li>Address history is replayed on demand by the node, not indexed per address.</li>
          <li>Pruned nodes may omit old block bodies and address history.</li>
          <li>Fee guidance reflects only this node's local mempool.</li>
          <li>Block and tx data come directly from the node RPC; this explorer adds no indexer.</li>
        </ul>
      </div>
    </div>
  </div>

  <div class="panel mt-3">
    <div class="panel-head">
      <div class="panel-title"><span class="dot"></span> JSON API</div>
      <span class="mono tiny muted">server-side RPC proxy</span>
    </div>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Endpoint</th>
            <th>Returns</th>
          </tr>
        </thead>
        <tbody>
          <tr><td>/api/info</td><td>Node chain, mempool, peer, and txindex status.</td></tr>
          <tr><td>/api/stream</td><td>Server-Sent Events (SSE) stream pushing live block and mempool updates.</td></tr>
          <tr><td>/api/dashboard</td><td>Aggregated chain stats, latest blocks, mempool, and fees.</td></tr>
          <tr><td>/api/blocks?before=&amp;after=&amp;count=</td><td>Paginated header window.</td></tr>
          <tr><td>/api/block/&lt;height-or-hash&gt;</td><td>Decoded block and transactions.</td></tr>
          <tr><td>/api/tx/&lt;txid&gt;</td><td>Decoded transaction or mempool summary.</td></tr>
          <tr><td>/api/address/&lt;address&gt;</td><td>Balance, UTXOs, and address history (Bech32m or legacy xsl1:/xsl2:).</td></tr>
          <tr><td>/api/mempool</td><td>Pending transaction summaries.</td></tr>
          <tr><td>/api/analytics?range=24h|7d|30d|all</td><td>Chain TPS, hashrate, difficulty, fees, block utilization, and node telemetry.</td></tr>
          <tr><td>/api/analytics/nodes</td><td>Discovered P2P nodes, reachability, geographic distribution, and node count history.</td></tr>
          <tr><td>/api/search?q=</td><td>Resolved explorer route for a query.</td></tr>
        </tbody>
      </table>
    </div>
  </div>

  <p class="note mt-3">
    Scruple is experimental software. This explorer is a read-only view of a node's RPC; it
    never signs transactions and never holds keys.
  </p>

  <p class="note mt-3">
    Learn how to build and operate a node in the
    <a href="https://docs.scruple.money" target="_blank" rel="noreferrer">documentation</a>, or read
    the project overview at <a href="https://scruple.money" target="_blank" rel="noreferrer">scruple.money</a>.
  </p>
</section>

<style>
  h1 {
    font-size: clamp(2rem, 4vw, 3rem);
  }

  .lede {
    max-width: 70ch;
    color: var(--ink-2);
    font-size: 1.02rem;
    line-height: 1.6;
  }

  .code {
    margin: 0;
    padding: 0.85rem 1rem;
    background: var(--bg-2);
    border: 1px solid var(--line);
    border-radius: 2px;
    font-family: var(--mono);
    font-size: 0.7rem;
    line-height: 1.7;
    color: var(--ink-2);
    overflow-x: auto;
    white-space: pre;
  }

  .list {
    margin: 0;
    padding-left: 1rem;
    line-height: 1.65;
  }

  .list li + li {
    margin-top: 0.35rem;
  }
</style>
