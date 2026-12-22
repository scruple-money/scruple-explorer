<script>
  import Amount from './Amount.svelte';
  import CopyButton from './CopyButton.svelte';
  import HashLink from './HashLink.svelte';
  import { formatBytes, formatCount, formatGrains, shortHash } from '$lib/format.js';

  let { decoded, rawHex = null } = $props();

  let hexMode = $state('annotated'); // 'annotated' | 'raw'
  let selectedSegIndex = $state(null);

  let anatomy = $derived(decoded?.anatomy ?? null);
  let authEntries = $derived(decoded?.auth ?? []);
  let outputs = $derived(decoded?.outputs ?? []);
  let inputs = $derived(decoded?.inputs ?? []);
  let checks = $derived(decoded?.checks ?? null);
  let segments = $derived(decoded?.segments ?? []);

  let selectedSegment = $derived(
    selectedSegIndex !== null && segments[selectedSegIndex] ? segments[selectedSegIndex] : null
  );

  let checkItems = $derived.by(() => {
    if (!checks) return [];
    const items = [
      {
        label: 'Non-malleable txid (unsigned body)',
        status: checks.txidMatches ? 'pass' : 'fail',
        detail: checks.txidMatches ? 'BLAKE3 verified' : 'Mismatch'
      },
      {
        label: 'Witness wtxid (full serialized tx)',
        status: checks.wtxidMatches ? 'pass' : 'fail',
        detail: checks.wtxidMatches ? 'BLAKE3 verified' : 'Mismatch'
      }
    ];
    if (!decoded.isCoinbase) {
      items.push({
        label: 'Strict ascending inputs (no duplicates)',
        status: checks.inputsCanonicalSorted ? 'pass' : 'fail',
        detail: checks.inputsCanonicalSorted ? `${inputs.length} sorted` : 'Non-canonical'
      });
    }
    items.push({
      label: 'Canonical output sorting',
      status: checks.outputsCanonicalSorted ? 'pass' : 'fail',
      detail: checks.outputsCanonicalSorted ? `${outputs.length} sorted` : 'Non-canonical'
    });
    if (!decoded.isCoinbase) {
      items.push({
        label: 'Strictly ascending deduplicated auth',
        status: checks.authCanonicalSorted ? 'pass' : 'fail',
        detail: checks.authCanonicalSorted ? `${authEntries.length} unique` : 'Non-canonical'
      });
      if (checks.authMatchesInputs !== null) {
        items.push({
          label: 'Auth ↔ spent UTXO commitment match',
          status: checks.authMatchesInputs ? 'pass' : 'fail',
          detail: checks.authMatchesInputs ? '1-to-1 verified' : 'Mismatch'
        });
      }
      if (checks.multisigOrderingValid !== null) {
        items.push({
          label: 'Multisig pubkeys & signer indices sorted',
          status: checks.multisigOrderingValid ? 'pass' : 'fail',
          detail: checks.multisigOrderingValid ? 'Canonical' : 'Non-canonical'
        });
      }
    }
    items.push({
      label: 'Transaction size ≤ 100 kB cap',
      status: checks.sizeWithinConsensusCap ? 'pass' : 'fail',
      detail: formatBytes(anatomy?.totalBytes)
    });
    items.push({
      label: 'Standard output count (≤ 64)',
      status: checks.standardOutputCount ? 'pass' : 'warn',
      detail: `${outputs.length} output${outputs.length === 1 ? '' : 's'}`
    });
    items.push({
      label: 'Policy dust floor (≥ 5,000 grains)',
      status: checks.allOutputsMeetDustPolicy ? 'pass' : 'warn',
      detail: checks.allOutputsMeetDustPolicy ? 'All standard' : 'Has sub-dust output'
    });
    return items;
  });

  function pctText(pct) {
    if (!Number.isFinite(pct) || pct <= 0) return '0%';
    if (pct < 1) return `${pct.toFixed(1)}%`;
    return `${Math.round(pct)}%`;
  }
</script>

{#if decoded}
  <section class="internals-wrap">
    <!-- 1. Wire Anatomy & Byte Breakdown -->
    <div class="box internals-panel">
      <div class="box-title">
        <span>Wire Anatomy &amp; Cryptography</span>
        <div class="inline">
          <span class="badge blue">
            {decoded.isCoinbase ? `Coinbase · flag ${decoded.flagHex}` : `Normal Spend · flag ${decoded.flagHex}`}
          </span>
          {#if anatomy?.hasMultisigAuth || anatomy?.hasMultisigOutput}
            <span class="badge purple-badge">Native Multisig</span>
          {/if}
          <span class="mono tiny muted">
            {formatBytes(anatomy?.totalBytes)} ({formatCount(anatomy?.totalBytes)} B)
          </span>
        </div>
      </div>

      <!-- Segmented byte breakdown bar -->
      {#if anatomy}
        <div class="anatomy-bar" role="img" aria-label="Transaction byte breakdown">
          {#if anatomy.headerBytes > 0}
            <div
              class="seg seg-header"
              style={`width: ${Math.max(1.2, anatomy.headerPct)}%`}
              title={`Header / Flag: ${anatomy.headerBytes} B (${pctText(anatomy.headerPct)})`}
            ></div>
          {/if}
          {#if anatomy.inputsBytes > 0}
            <div
              class="seg seg-input"
              style={`width: ${Math.max(1.5, anatomy.inputsPct)}%`}
              title={`Compact OutPoint Inputs: ${anatomy.inputsBytes} B (${pctText(anatomy.inputsPct)})`}
            ></div>
          {/if}
          {#if anatomy.outputsBytes > 0}
            <div
              class="seg seg-output"
              style={`width: ${Math.max(2, anatomy.outputsPct)}%`}
              title={`Fixed-Format Outputs: ${anatomy.outputsBytes} B (${pctText(anatomy.outputsPct)})`}
            ></div>
          {/if}
          {#if anatomy.authBytes > 0}
            <div
              class="seg seg-auth"
              style={`width: ${Math.max(2, anatomy.authPct)}%`}
              title={`SQIsign Authorizations: ${anatomy.authBytes} B (${pctText(anatomy.authPct)})`}
            ></div>
          {/if}
        </div>

        <div class="anatomy-legend mono">
          <div class="legend-item">
            <span class="swatch seg-header"></span>
            <span class="muted">Header</span>
            <strong>{formatCount(anatomy.headerBytes)} B</strong>
            <span class="dim">({pctText(anatomy.headerPct)})</span>
          </div>
          {#if !decoded.isCoinbase}
            <div class="legend-item">
              <span class="swatch seg-input"></span>
              <span class="muted">Inputs ({inputs.length})</span>
              <strong>{formatCount(anatomy.inputsBytes)} B</strong>
              <span class="dim">({pctText(anatomy.inputsPct)})</span>
            </div>
          {/if}
          <div class="legend-item">
            <span class="swatch seg-output"></span>
            <span class="muted">Outputs ({outputs.length})</span>
            <strong>{formatCount(anatomy.outputsBytes)} B</strong>
            <span class="dim">({pctText(anatomy.outputsPct)})</span>
          </div>
          {#if !decoded.isCoinbase}
            <div class="legend-item">
              <span class="swatch seg-auth"></span>
              <span class="muted">SQIsign Auth ({authEntries.length})</span>
              <strong>{formatCount(anatomy.authBytes)} B</strong>
              <span class="dim">({pctText(anatomy.authPct)})</span>
            </div>
          {/if}
        </div>

        <!-- Protocol-level efficiency & hash metrics -->
        <div class="metric-strip mono">
          <div class="metric-chip">
            <span class="muted tiny">Unsigned body → txid</span>
            <div class="metric-val">{formatCount(anatomy.bodyBytes)} B</div>
            <div class="dim tiny">BLAKE3("scruple-txid-v1" || body)</div>
          </div>
          <div class="metric-chip">
            <span class="muted tiny">Witness auth → wtxid</span>
            <div class="metric-val">
              {decoded.isCoinbase ? '0 B (PoW coinbase)' : `${formatCount(anatomy.authBytes)} B`}
            </div>
            <div class="dim tiny">
              {decoded.isCoinbase
                ? 'Excluded from txid & auth'
                : `${anatomy.totalSignatures} sig${anatomy.totalSignatures === 1 ? '' : 's'} · ${anatomy.totalPubkeys} pubkey${anatomy.totalPubkeys === 1 ? '' : 's'}`}
            </div>
          </div>
          {#if !decoded.isCoinbase}
            <div class="metric-chip">
              <span class="muted tiny">Compact OutPoints</span>
              <div class="metric-val accent">{formatCount(anatomy.inputsBytes)} B</div>
              <div class="dim tiny">
                Saved {formatCount(anatomy.outpointSavedBytes)} B vs 36 B (txid, vout)
              </div>
            </div>
            <div class="metric-chip">
              <span class="muted tiny">Auth deduplication</span>
              {#if anatomy.dedupEliminatedAuths > 0}
                <div class="metric-val green">
                  −{formatCount(anatomy.dedupSavedBytes)} B saved
                </div>
                <div class="dim tiny">
                  {inputs.length} inputs → {authEntries.length} unique auth entr{authEntries.length === 1 ? 'y' : 'ies'}
                </div>
              {:else}
                <div class="metric-val">
                  {authEntries.length} / {inputs.length} unique
                </div>
                <div class="dim tiny">1 auth per distinct spent address</div>
              {/if}
            </div>
          {:else}
            <div class="metric-chip">
              <span class="muted tiny">Coinbase height</span>
              <div class="metric-val">#{formatCount(decoded.coinbaseHeight)}</div>
              <div class="dim tiny">Varint-encoded in unsigned body</div>
            </div>
            <div class="metric-chip">
              <span class="muted tiny">Authorization</span>
              <div class="metric-val">RandomX PoW</div>
              <div class="dim tiny">Validated by block header target</div>
            </div>
          {/if}
        </div>
      {/if}

      <!-- Cryptographic hashes (txid, wtxid, sighash) -->
      <div class="hash-table mono">
        <div class="hash-row">
          <span class="hash-key">
            <span>txid</span>
            <span class="dim tiny">scruple-txid-v1</span>
          </span>
          <span class="hash-val">
            <span class="hash-full">{decoded.txid}</span>
            <CopyButton value={decoded.txid} label="Copy txid" />
          </span>
        </div>
        <div class="hash-row">
          <span class="hash-key">
            <span>wtxid</span>
            <span class="dim tiny">scruple-wtxid-v1</span>
          </span>
          <span class="hash-val">
            <span class="hash-full">{decoded.wtxid}</span>
            <CopyButton value={decoded.wtxid} label="Copy wtxid" />
          </span>
        </div>
        {#if !decoded.isCoinbase}
          <div class="hash-row">
            <span class="hash-key">
              <span>sighash</span>
              <span class="dim tiny">scruple-sighash-v1</span>
            </span>
            <span class="hash-val">
              {#if decoded.sighash}
                <span class="hash-full accent">{decoded.sighash}</span>
                <CopyButton value={decoded.sighash} label="Copy sighash" />
              {:else}
                <span class="muted tiny">
                  Requires creating txids for all spent outpoints (available when node RPC is connected and blocks are unpruned)
                </span>
              {/if}
            </span>
          </div>
        {/if}
      </div>
    </div>

    <!-- 2. Authorizations & SQIsign Signatures -->
    <div class="box internals-panel">
      <div class="box-title">
        <span>
          Authorizations &amp; SQIsign Signatures
        </span>
        <span class="mono tiny muted">
          {#if decoded.isCoinbase}
            Coinbase · no TxAuth entries
          {:else}
            {formatCount(authEntries.length)} auth entr{authEntries.length === 1 ? 'y' : 'ies'} ·
            {formatCount(anatomy?.totalSignatures ?? 0)} compressed SQIsign L1 signature{(anatomy?.totalSignatures ?? 0) === 1 ? '' : 's'}
          {/if}
        </span>
      </div>

      {#if decoded.isCoinbase}
        <div class="coinbase-internals">
          <span class="badge purple-badge">Coinbase Issuance</span>
          <p class="small muted">
            Coinbase transactions (<code>flag = 0x01</code>) carry no inputs and no <code>TxAuth</code>
            section. Minting authority is proven by the containing block's RandomX Proof-of-Work header
            at height <strong class="mono">#{formatCount(decoded.coinbaseHeight)}</strong>.
          </p>
        </div>
      {:else if authEntries.length === 0}
        <div class="empty-state">No authorization entries decoded.</div>
      {:else}
        <div class="auth-list">
          {#each authEntries as entry}
            <article class="auth-card" id={`auth-${entry.index}`}>
              <div class="auth-head">
                <div class="inline">
                  <span class="auth-idx mono">Auth #{entry.index}</span>
                  <span class="badge" class:blue={entry.tag === 1} class:purple-badge={entry.tag === 2}>
                    Tag {entry.tagHex} · {entry.label}
                  </span>
                  {#if entry.matchesSpentUtxo === true}
                    <span class="badge green" title="Derived BLAKE3 address hash matches spent input UTXO">
                      Commitment verified ✓
                    </span>
                  {:else if entry.matchesSpentUtxo === false}
                    <span class="badge red">Commitment mismatch</span>
                  {/if}
                </div>
                <div class="inline mono tiny muted">
                  <span>{formatCount(entry.wireBytes)} B</span>
                  <span>·</span>
                  <span>bytes {formatCount(entry.wireOffset)}–{formatCount(entry.wireOffset + entry.wireBytes - 1)}</span>
                </div>
              </div>

              <!-- Derived address commitment & authorized inputs -->
              <div class="auth-meta">
                <div class="meta-row">
                  <span class="meta-label">Derived Address</span>
                  <div class="meta-val">
                    {#if entry.address}
                      <HashLink value={entry.address} kind="address" full />
                    {/if}
                    {#if entry.bech32mAddress && entry.legacyAddress && entry.bech32mAddress !== entry.legacyAddress}
                      <span class="tiny muted mono">Legacy: {shortHash(entry.legacyAddress, 14, 10)}</span>
                    {/if}
                  </div>
                </div>
                <div class="meta-row">
                  <span class="meta-label">
                    Address Hash
                    <span class="dim tiny mono">({entry.spendingCondition.domain})</span>
                  </span>
                  <div class="meta-val mono">
                    <span class="hash-inline">{entry.addr_hash}</span>
                    <CopyButton value={entry.addr_hash} label="Copy derived address hash" />
                  </div>
                </div>
                <div class="meta-row">
                  <span class="meta-label">Authorizes Inputs</span>
                  <div class="meta-val">
                    {#if entry.authorizedInputIndices.length > 0}
                      <div class="inline">
                        {#each entry.authorizedInputIndices as inpIdx}
                          <span class="badge dim mono">Input #{inpIdx}</span>
                        {/each}
                        {#if entry.authorizedInputIndices.length > 1}
                          <span class="tiny green mono">
                            Deduplicated · saved {formatCount((entry.authorizedInputIndices.length - 1) * entry.wireBytes)} B
                          </span>
                        {/if}
                      </div>
                    {:else}
                      <span class="muted tiny">Input prevout hashes unavailable</span>
                    {/if}
                  </div>
                </div>
                <div class="meta-row">
                  <span class="meta-label">Spending Condition</span>
                  <div class="meta-val small muted">{entry.spendingCondition.rule}</div>
                </div>
              </div>

              {#if entry.kind === 'single_sig' && entry.pubkey && entry.signature}
                <!-- Single-Key SQIsign L1 Public Key -->
                <div class="crypto-block">
                  <div class="crypto-head">
                    <div class="inline">
                      <span class="crypto-title">SQIsign Level 1 Public Key</span>
                      <span class="badge dim mono">83 B · p324_3</span>
                    </div>
                    <CopyButton value={entry.pubkey.hex} label="Copy 83-byte SQIsign public key" />
                  </div>
                  <div class="hex-box mono">{entry.pubkey.hex}</div>

                  <details class="sub-details">
                    <summary>Curve internals · E_pk.A ∈ Fp² (82 B) + basis hint ({entry.pubkey.hintPkHex})</summary>
                    <div class="field-grid mono tiny">
                      <div class="field-row">
                        <span class="muted">E_pk.A (real, 41 B)</span>
                        <span class="field-hex">{entry.pubkey.curveA.reHex}</span>
                      </div>
                      <div class="field-row">
                        <span class="muted">E_pk.A (imag, 41 B)</span>
                        <span class="field-hex">{entry.pubkey.curveA.imHex}</span>
                      </div>
                      <div class="field-row">
                        <span class="muted">hint_pk (1 B)</span>
                        <span>
                          {entry.pubkey.hintPkHex} (decimal {entry.pubkey.hintPk} · hint_a={entry.pubkey.hintA}, hint_p={entry.pubkey.hintP}{entry.pubkey.isE0 ? ' · E₀ curve' : ''})
                        </span>
                      </div>
                    </div>
                  </details>
                </div>

                <!-- Single-Key Compressed SQIsign L1 Signature -->
                <div class="crypto-block">
                  <div class="crypto-head">
                    <div class="inline">
                      <span class="crypto-title">Compressed SQIsign Level 1 Signature</span>
                      <span class="badge dim mono">176 B (200 B uncompressed)</span>
                      {#if decoded.sighash}
                        <span class="tiny muted mono">signs {shortHash(decoded.sighash, 8, 6)}</span>
                      {/if}
                    </div>
                    <CopyButton value={entry.signature.hex} label="Copy 176-byte SQIsign signature" />
                  </div>
                  <div class="hex-box mono">{entry.signature.hex}</div>

                  <details class="sub-details">
                    <summary>
                      Signature internals · A_aux (82 B), 3 matrix scalars (75 B), challenge (16 B), hints ({entry.signature.hintAuxHex}, {entry.signature.hintChallHex})
                    </summary>
                    <div class="field-grid mono tiny">
                      <div class="field-row">
                        <span class="muted">E_aux.A (real, 41 B)</span>
                        <span class="field-hex">{entry.signature.auxCurveA.reHex}</span>
                      </div>
                      <div class="field-row">
                        <span class="muted">E_aux.A (imag, 41 B)</span>
                        <span class="field-hex">{entry.signature.auxCurveA.imHex}</span>
                      </div>
                      <div class="field-row">
                        <span class="muted">
                          M₀₀ mod 2¹⁹⁶ (25 B)
                          {#if entry.signature.pivot === 'm00'}<span class="badge blue">odd pivot</span>{/if}
                        </span>
                        <span class="field-hex">{entry.signature.m00Hex}</span>
                      </div>
                      <div class="field-row">
                        <span class="muted">
                          M₀₁ mod 2¹⁹⁶ (25 B)
                          {#if entry.signature.pivot === 'm01'}<span class="badge blue">odd pivot</span>{/if}
                        </span>
                        <span class="field-hex">{entry.signature.m01Hex}</span>
                      </div>
                      <div class="field-row">
                        <span class="muted">
                          {entry.signature.mVarLabel.toUpperCase()} mod 2¹⁹⁶ (25 B)
                          <span class="dim">({entry.signature.recoveredEntry.toUpperCase()} via Weil pairing)</span>
                        </span>
                        <span class="field-hex">{entry.signature.mVarHex}</span>
                      </div>
                      <div class="field-row">
                        <span class="muted">Challenge scalar (16 B · 128-bit SHAKE256)</span>
                        <span class="field-hex accent">{entry.signature.challengeHex}</span>
                      </div>
                      <div class="field-row">
                        <span class="muted">Bit-196 flags (1 B)</span>
                        <span>
                          {entry.signature.bitsHex} (m00={entry.signature.bitsFlags.m00}, m01={entry.signature.bitsFlags.m01}, m10={entry.signature.bitsFlags.m10}, m11={entry.signature.bitsFlags.m11})
                        </span>
                      </div>
                      <div class="field-row">
                        <span class="muted">Basis hints (2 B)</span>
                        <span>
                          hint_aux={entry.signature.hintAuxHex} ({entry.signature.hintAux}) · hint_chall={entry.signature.hintChallHex} ({entry.signature.hintChall})
                        </span>
                      </div>
                    </div>
                  </details>
                </div>
              {:else if entry.kind === 'multisig' && entry.multisig}
                <!-- Multisig Cosigner Public Keys -->
                <div class="crypto-block">
                  <div class="crypto-head">
                    <div class="inline">
                      <span class="crypto-title">
                        Cosigner Public Keys ({entry.multisig.keyCount} keys · {entry.multisig.threshold} required)
                      </span>
                      <span class="badge purple-badge mono">
                        {entry.multisig.threshold}-of-{entry.multisig.keyCount}
                      </span>
                    </div>
                    <span class="mono tiny muted">Strictly ascending lexicographical order</span>
                  </div>

                  <div class="cosigner-list">
                    {#each entry.multisig.cosigners as pk}
                      <div class="cosigner-item" class:signed={pk.signed}>
                        <div class="cosigner-head">
                          <div class="inline">
                            <span class="mono small"><strong>Key #{pk.cosignerIndex}</strong></span>
                            {#if pk.signed}
                              <span class="badge green">Signed · Sig #{pk.sigPosition}</span>
                            {:else}
                              <span class="badge dim">Did not sign</span>
                            {/if}
                            <span class="tiny muted mono" title={pk.keyFingerprint}>
                              v1 id: <HashLink value={pk.keyV1Address} kind="address" head={8} tail={6} copy={false} />
                            </span>
                          </div>
                          <CopyButton value={pk.hex} label={`Copy cosigner #${pk.cosignerIndex} public key`} />
                        </div>
                        <div class="hex-box mono compact">{pk.hex}</div>
                        <details class="sub-details">
                          <summary>Curve internals · E_pk.A (82 B) + hint_pk ({pk.hintPkHex})</summary>
                          <div class="field-grid mono tiny">
                            <div class="field-row">
                              <span class="muted">E_pk.A (real, 41 B)</span>
                              <span class="field-hex">{pk.curveA.reHex}</span>
                            </div>
                            <div class="field-row">
                              <span class="muted">E_pk.A (imag, 41 B)</span>
                              <span class="field-hex">{pk.curveA.imHex}</span>
                            </div>
                            <div class="field-row">
                              <span class="muted">hint_pk (1 B)</span>
                              <span>{pk.hintPkHex} (hint_a={pk.hintA}, hint_p={pk.hintP})</span>
                            </div>
                          </div>
                        </details>
                      </div>
                    {/each}
                  </div>
                </div>

                <!-- Multisig Signatures -->
                <div class="crypto-block">
                  <div class="crypto-head">
                    <div class="inline">
                      <span class="crypto-title">
                        Multisig SQIsign Level 1 Signatures ({entry.multisig.sigCount} × 176 B)
                      </span>
                    </div>
                    <span class="mono tiny muted">Strictly ascending signer indices</span>
                  </div>

                  <div class="cosigner-list">
                    {#each entry.multisig.signatures as sig}
                      <div class="cosigner-item signed">
                        <div class="cosigner-head">
                          <div class="inline">
                            <span class="mono small"><strong>Signature #{sig.sigIndex}</strong></span>
                            <span class="badge blue mono">Signer Key #{sig.signerIndex}</span>
                            <span class="tiny muted mono">176 B compressed</span>
                          </div>
                          <CopyButton value={sig.hex} label={`Copy multisig signature #${sig.sigIndex}`} />
                        </div>
                        <div class="hex-box mono compact">{sig.hex}</div>
                        <details class="sub-details">
                          <summary>
                            Signature internals · challenge {shortHash(sig.challengeHex, 8, 6)}, hints ({sig.hintAuxHex}, {sig.hintChallHex})
                          </summary>
                          <div class="field-grid mono tiny">
                            <div class="field-row">
                              <span class="muted">E_aux.A (real, 41 B)</span>
                              <span class="field-hex">{sig.auxCurveA.reHex}</span>
                            </div>
                            <div class="field-row">
                              <span class="muted">E_aux.A (imag, 41 B)</span>
                              <span class="field-hex">{sig.auxCurveA.imHex}</span>
                            </div>
                            <div class="field-row">
                              <span class="muted">M₀₀ mod 2¹⁹⁶ (25 B)</span>
                              <span class="field-hex">{sig.m00Hex}</span>
                            </div>
                            <div class="field-row">
                              <span class="muted">M₀₁ mod 2¹⁹⁶ (25 B)</span>
                              <span class="field-hex">{sig.m01Hex}</span>
                            </div>
                            <div class="field-row">
                              <span class="muted">{sig.mVarLabel.toUpperCase()} mod 2¹⁹⁶ (25 B)</span>
                              <span class="field-hex">{sig.mVarHex}</span>
                            </div>
                            <div class="field-row">
                              <span class="muted">Challenge scalar (16 B)</span>
                              <span class="field-hex accent">{sig.challengeHex}</span>
                            </div>
                            <div class="field-row">
                              <span class="muted">Bits &amp; hints</span>
                              <span>
                                bits={sig.bitsHex} · hint_aux={sig.hintAuxHex} · hint_chall={sig.hintChallHex}
                              </span>
                            </div>
                          </div>
                        </details>
                      </div>
                    {/each}
                  </div>
                </div>
              {/if}
            </article>
          {/each}
        </div>
      {/if}
    </div>

    <!-- 3. Output Spending Conditions (Scriptless Commitments) -->
    <div class="box internals-panel">
      <div class="box-title">
        <span>Output Spending Conditions</span>
        <span class="mono tiny muted">
          Fixed-format scriptless commitments · no Script VM / no OP_RETURN
        </span>
      </div>

      <div class="cond-list">
        {#each outputs as out}
          <div class="cond-card">
            <div class="cond-head">
              <div class="inline">
                <span class="auth-idx mono">Output #{out.index}</span>
                <span class="badge" class:blue={out.addr_version === 1} class:purple-badge={out.addr_version === 2}>
                  {out.spendingCondition.code} · {out.spendingCondition.label}
                </span>
                {#if out.meetsDustPolicy}
                  <span class="badge dim">Standard</span>
                {:else}
                  <span class="badge gold" title="Below non-consensus 5,000-grain mempool dust floor">
                    Sub-dust (&lt;5,000 gr)
                  </span>
                {/if}
              </div>
              <div class="inline mono">
                <strong><Amount grains={out.amountStr} /></strong>
                <span class="tiny muted">({formatGrains(out.amountStr)})</span>
                <span class="tiny dim">· {out.wireBytes} B</span>
              </div>
            </div>

            <div class="cond-body">
              <div class="meta-row">
                <span class="meta-label">Recipient Address</span>
                <div class="meta-val">
                  {#if out.address}
                    <HashLink value={out.address} kind="address" full />
                  {/if}
                  {#if out.bech32mAddress && out.legacyAddress && out.bech32mAddress !== out.legacyAddress}
                    <span class="tiny muted mono">Legacy: {out.legacyAddress}</span>
                  {/if}
                </div>
              </div>
              <div class="meta-row">
                <span class="meta-label">
                  32 B Commitment
                  <span class="dim tiny mono">(version {out.spendingCondition.tagHex})</span>
                </span>
                <div class="meta-val mono">
                  <span class="hash-inline">{out.addr_hash}</span>
                  <CopyButton value={out.addr_hash} label={`Copy output #${out.index} commitment hash`} />
                </div>
              </div>
              <div class="meta-row">
                <span class="meta-label">Unlock Rule</span>
                <div class="meta-val small muted">
                  <span>{out.spendingCondition.rule}</span>
                  {#if out.spendingCondition.formula}
                    <code class="formula-chip">{out.spendingCondition.formula}</code>
                  {/if}
                </div>
              </div>
              <div class="meta-row">
                <span class="meta-label">Wire Bytes</span>
                <div class="meta-val mono tiny">
                  <span class="dim">bytes {formatCount(out.wireOffset)}–{formatCount(out.wireOffset + out.wireBytes - 1)} ({out.wireBytes} B):</span>
                  <span class="hash-inline">{out.wireHex}</span>
                  <CopyButton value={out.wireHex} label={`Copy output #${out.index} wire hex`} />
                </div>
              </div>
            </div>
          </div>
        {/each}
      </div>
    </div>

    <!-- 4. Consensus & Structural Checks -->
    {#if checkItems.length > 0}
      <div class="box internals-panel">
        <div class="box-title">
          <span>Canonical &amp; Consensus Checks</span>
          <span class="mono tiny muted">Verified client/server-side from canonical wire bytes</span>
        </div>

        <div class="checks-grid">
          {#each checkItems as item}
            <div class="check-item" class:fail={item.status === 'fail'} class:warn={item.status === 'warn'}>
              <span class="check-icon" aria-hidden="true">
                {item.status === 'pass' ? '✓' : item.status === 'warn' ? '!' : '✕'}
              </span>
              <div class="check-text">
                <div class="check-label">{item.label}</div>
                <div class="check-detail mono tiny">{item.detail}</div>
              </div>
            </div>
          {/each}
        </div>
      </div>
    {/if}

    <!-- 5. Interactive Wire Hex Disassembly -->
    {#if rawHex || decoded.bodyHex}
      {@const fullHex = rawHex ?? (decoded.bodyHex + decoded.authHex)}
      <div class="box internals-panel">
        <div class="box-title">
          <span>Wire Hex Disassembly</span>
          <div class="inline">
            <div class="mode-toggle" role="group" aria-label="Hex view mode">
              <button
                type="button"
                class:active={hexMode === 'annotated'}
                onclick={() => (hexMode = 'annotated')}
              >Color-coded</button>
              <button
                type="button"
                class:active={hexMode === 'raw'}
                onclick={() => (hexMode = 'raw')}
              >Plain hex</button>
            </div>
            <CopyButton value={fullHex} label="Copy full raw transaction hex" />
          </div>
        </div>

        {#if hexMode === 'annotated' && segments.length > 0}
          <div class="seg-inspector mono tiny">
            {#if selectedSegment}
              <span class={`swatch seg-${selectedSegment.kind}`}></span>
              <strong>{selectedSegment.label}</strong>
              <span class="muted">
                · bytes {formatCount(selectedSegment.start)}–{formatCount(selectedSegment.end - 1)} ({formatCount(selectedSegment.bytes)} B)
              </span>
              <span class="seg-copy">
                <CopyButton value={selectedSegment.hex} label="Copy selected field hex" />
              </span>
            {:else}
              <span class="muted">Click or hover any colored byte segment below to inspect its wire field, offset, and length.</span>
            {/if}
          </div>

          <div class="annotated-hex mono">
            {#each segments as seg, idx}
              <button
                type="button"
                class={`hex-seg hex-seg-${seg.kind}`}
                class:selected={selectedSegIndex === idx}
                title={`${seg.label} (bytes ${seg.start}..${seg.end - 1}, ${seg.bytes} B)`}
                onmouseenter={() => (selectedSegIndex = idx)}
                onclick={() => (selectedSegIndex = selectedSegIndex === idx ? null : idx)}
              >{seg.hex}</button>
            {/each}
          </div>
        {:else}
          <div class="raw-copy-bar mono tiny muted">
            <span>{formatCount(fullHex.length)} hex chars ({formatBytes(fullHex.length / 2)})</span>
            <div class="inline">
              {#if decoded.bodyHex}
                <span class="inline">
                  <span>Unsigned body ({formatCount(decoded.bodyHex.length / 2)} B)</span>
                  <CopyButton value={decoded.bodyHex} label="Copy unsigned body hex" />
                </span>
              {/if}
              {#if decoded.authHex}
                <span class="inline">
                  <span>Auth section ({formatCount(decoded.authHex.length / 2)} B)</span>
                  <CopyButton value={decoded.authHex} label="Copy auth section hex" />
                </span>
              {/if}
            </div>
          </div>
          <pre class="raw-hex mt-1">{fullHex}</pre>
        {/if}
      </div>
    {/if}
  </section>
{/if}

<style>
  .internals-wrap {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    margin-top: 1.25rem;
  }

  .internals-panel {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .internals-panel .box-title {
    margin-bottom: 0;
  }

  .purple-badge {
    background: var(--purple);
    color: #fff;
  }

  /* Anatomy bar */
  .anatomy-bar {
    display: flex;
    width: 100%;
    height: 14px;
    border-radius: 4px;
    overflow: hidden;
    background: rgba(255, 255, 255, 0.05);
    gap: 2px;
  }

  .seg {
    height: 100%;
    min-width: 4px;
    transition: opacity 120ms ease;
  }

  .seg-header {
    background: var(--accent-3);
  }

  .seg-input {
    background: var(--accent);
  }

  .seg-output {
    background: var(--green-badge);
  }

  .seg-auth {
    background: var(--purple-bright);
  }

  .anatomy-legend {
    display: flex;
    align-items: center;
    gap: 1.15rem;
    flex-wrap: wrap;
    font-size: 0.74rem;
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .swatch {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 2px;
    flex-shrink: 0;
  }

  /* Metric chips */
  .metric-strip {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.65rem;
  }

  .metric-chip {
    padding: 0.6rem 0.75rem;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: 4px;
    display: flex;
    flex-direction: column;
    gap: 0.14rem;
    min-width: 0;
  }

  .metric-val {
    font-size: 0.86rem;
    font-weight: 600;
    color: var(--ink);
  }

  /* Hash table */
  .hash-table {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line);
    border-radius: 4px;
    overflow: hidden;
    background: var(--panel-2);
  }

  .hash-row {
    display: grid;
    grid-template-columns: 150px minmax(0, 1fr);
    align-items: center;
    gap: 0.75rem;
    padding: 0.55rem 0.8rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.045);
    font-size: 0.76rem;
  }

  .hash-row:last-child {
    border-bottom: 0;
  }

  .hash-key {
    display: flex;
    flex-direction: column;
    gap: 0.05rem;
    color: var(--ink-2);
    font-weight: 500;
  }

  .hash-val {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-width: 0;
  }

  .hash-full {
    overflow-wrap: anywhere;
    word-break: break-all;
    color: var(--ink);
  }

  .hash-inline {
    overflow-wrap: anywhere;
    word-break: break-all;
    color: var(--ink-2);
    font-size: 0.74rem;
  }

  /* Coinbase note */
  .coinbase-internals {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding: 0.75rem 0.9rem;
    background: rgba(98, 37, 178, 0.12);
    border: 1px solid rgba(147, 57, 244, 0.3);
    border-radius: 4px;
  }

  /* Auth & Condition cards */
  .auth-list,
  .cond-list {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .auth-card,
  .cond-card {
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: 5px;
    overflow: hidden;
  }

  .auth-head,
  .cond-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding: 0.6rem 0.85rem;
    background: rgba(0, 0, 0, 0.24);
    border-bottom: 1px solid var(--line);
  }

  .auth-idx {
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--ink);
  }

  .auth-meta,
  .cond-body {
    display: flex;
    flex-direction: column;
  }

  .meta-row {
    display: grid;
    grid-template-columns: 185px minmax(0, 1fr);
    align-items: baseline;
    gap: 0.75rem;
    padding: 0.5rem 0.85rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  }

  .meta-row:last-child {
    border-bottom: 0;
  }

  .meta-label {
    font-size: 0.76rem;
    color: var(--muted);
  }

  .meta-val {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
    min-width: 0;
  }

  .formula-chip {
    display: inline-block;
    padding: 0.12rem 0.4rem;
    border-radius: 3px;
    background: rgba(0, 221, 255, 0.08);
    border: 1px solid rgba(0, 221, 255, 0.22);
    color: var(--accent);
    font-family: var(--mono);
    font-size: 0.68rem;
  }

  /* Crypto key & signature blocks */
  .crypto-block {
    padding: 0.7rem 0.85rem;
    border-top: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .crypto-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .crypto-title {
    font-size: 0.8rem;
    font-weight: 500;
    color: var(--ink);
  }

  .hex-box {
    padding: 0.55rem 0.7rem;
    background: rgba(0, 0, 0, 0.34);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 4px;
    font-size: 0.7rem;
    line-height: 1.5;
    color: var(--ink-2);
    word-break: break-all;
    overflow-wrap: anywhere;
  }

  .hex-box.compact {
    font-size: 0.67rem;
    padding: 0.45rem 0.6rem;
  }

  .sub-details {
    margin-top: 0.1rem;
  }

  .sub-details summary {
    cursor: pointer;
    font-size: 0.72rem;
    color: var(--accent);
    user-select: none;
  }

  .sub-details summary:hover {
    text-decoration: underline;
  }

  .field-grid {
    margin-top: 0.45rem;
    padding: 0.5rem 0.65rem;
    background: rgba(0, 0, 0, 0.22);
    border: 1px solid rgba(255, 255, 255, 0.05);
    border-radius: 4px;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .field-row {
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr);
    gap: 0.6rem;
    align-items: baseline;
  }

  .field-hex {
    word-break: break-all;
    overflow-wrap: anywhere;
    color: var(--ink-2);
  }

  /* Multisig cosigners */
  .cosigner-list {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .cosigner-item {
    padding: 0.55rem 0.7rem;
    border-radius: 4px;
    background: rgba(0, 0, 0, 0.18);
    border: 1px solid rgba(255, 255, 255, 0.06);
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .cosigner-item.signed {
    border-color: rgba(24, 152, 59, 0.4);
    background: rgba(24, 152, 59, 0.06);
  }

  .cosigner-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  /* Consensus checks */
  .checks-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.55rem;
  }

  .check-item {
    display: flex;
    align-items: flex-start;
    gap: 0.55rem;
    padding: 0.55rem 0.7rem;
    border-radius: 4px;
    background: rgba(24, 152, 59, 0.07);
    border: 1px solid rgba(24, 152, 59, 0.25);
  }

  .check-item.warn {
    background: rgba(255, 159, 0, 0.08);
    border-color: rgba(255, 159, 0, 0.3);
  }

  .check-item.fail {
    background: rgba(214, 51, 74, 0.1);
    border-color: rgba(214, 51, 74, 0.35);
  }

  .check-icon {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    display: inline-grid;
    place-items: center;
    font-size: 0.68rem;
    font-weight: 700;
    background: var(--green-badge);
    color: #fff;
    margin-top: 1px;
  }

  .check-item.warn .check-icon {
    background: var(--orange);
    color: #161616;
  }

  .check-item.fail .check-icon {
    background: var(--red-badge);
  }

  .check-text {
    min-width: 0;
  }

  .check-label {
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--ink);
    line-height: 1.3;
  }

  .check-detail {
    color: var(--muted);
    margin-top: 0.1rem;
  }

  /* Wire Hex Disassembly */
  .mode-toggle {
    display: inline-flex;
    border: 1px solid var(--line-2);
    border-radius: 4px;
    overflow: hidden;
    background: var(--panel-2);
  }

  .mode-toggle button {
    border: 0;
    background: transparent;
    color: var(--muted);
    padding: 0.2rem 0.55rem;
    font-size: 0.7rem;
    font-weight: 500;
  }

  .mode-toggle button.active {
    background: var(--blue);
    color: #fff;
  }

  .seg-inspector {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    padding: 0.45rem 0.7rem;
    border-radius: 4px;
    background: var(--panel-2);
    border: 1px solid var(--line);
    min-height: 34px;
  }

  .seg-copy {
    margin-left: auto;
  }

  .annotated-hex {
    padding: 0.7rem;
    background: rgba(0, 0, 0, 0.34);
    border: 1px solid var(--line);
    border-radius: 4px;
    font-size: 0.7rem;
    line-height: 1.65;
    word-break: break-all;
    overflow-wrap: anywhere;
  }

  .hex-seg {
    display: inline;
    padding: 0.08rem 0.12rem;
    margin: 0;
    border: 0;
    border-radius: 2px;
    background: transparent;
    text-align: left;
    word-break: break-all;
    font: inherit;
    line-height: inherit;
    transition: background 100ms ease, color 100ms ease;
  }

  .hex-seg-header {
    color: #82b3ff;
    background: rgba(76, 141, 255, 0.14);
  }

  .hex-seg-input {
    color: #66ecff;
    background: rgba(0, 221, 255, 0.12);
  }

  .hex-seg-output {
    color: #7ee39b;
    background: rgba(24, 152, 59, 0.15);
  }

  .hex-seg-auth {
    color: #cf9eff;
    background: rgba(147, 57, 244, 0.14);
  }

  .hex-seg:hover,
  .hex-seg.selected {
    outline: 1px solid rgba(255, 255, 255, 0.55);
    filter: brightness(1.25);
  }

  .raw-copy-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  @media (max-width: 960px) {
    .metric-strip {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .checks-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 680px) {
    .hash-row,
    .meta-row,
    .field-row {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.25rem;
    }

    .checks-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
