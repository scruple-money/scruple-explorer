<script>
  import { onDestroy } from 'svelte';
  import { buildQrSvgData, buildQrSvgMarkup } from '$lib/qr.js';

  let {
    address = '',
    format = null,
    network = null
  } = $props();

  let dialogEl = $state(null);
  let modalOpen = $state(false);
  let copied = $state(false);
  let copyTimer;

  let qr = $derived(buildQrSvgData(address));
  let formatLabel = $derived(
    format === 'bech32m' ? 'Bech32m' : format === 'legacy' ? 'Legacy' : null
  );

  $effect(() => {
    // Close any open modal if the user navigates to a different address.
    void address;
    if (dialogEl?.open) {
      dialogEl.close();
    }
    modalOpen = false;
    copied = false;
  });

  function openModal() {
    if (!qr) return;
    modalOpen = true;
    if (dialogEl && !dialogEl.open) {
      dialogEl.showModal();
    }
  }

  function closeModal() {
    if (dialogEl?.open) {
      dialogEl.close();
    }
    modalOpen = false;
  }

  function handleDialogClose() {
    modalOpen = false;
  }

  function fallbackCopy(text) {
    const host = dialogEl?.open ? dialogEl : document.body;
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    host.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
    } finally {
      host.removeChild(area);
    }
  }

  async function copyAddress() {
    if (!address) return;
    const text = String(address);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        fallbackCopy(text);
      }
    } catch {
      fallbackCopy(text);
    }
    copied = true;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copied = false;
    }, 1600);
  }

  function downloadSvg() {
    if (!address) return;
    const markup = buildQrSvgMarkup(address, { size: 512 });
    if (!markup) return;
    const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const slug = String(address).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
    const link = document.createElement('a');
    link.href = url;
    link.download = `scruple-${slug}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  onDestroy(() => clearTimeout(copyTimer));
</script>

{#if qr}
  <div class="address-qr">
    <button
      type="button"
      class="qr-trigger"
      onclick={openModal}
      aria-label="Enlarge QR code for address {address}"
      title="Click to enlarge QR code"
    >
      <span class="qr-frame">
        <svg
          class="qr-svg"
          viewBox="0 0 {qr.size} {qr.size}"
          width="124"
          height="124"
          shape-rendering="crispEdges"
          role="img"
          aria-label="QR code for address {address}"
        >
          <rect width={qr.size} height={qr.size} fill="#ffffff" />
          <path d={qr.pathData} fill="#11131f" />
        </svg>
      </span>

      <span class="qr-meta">
        <span class="qr-mobile-title">Address QR code</span>
        <span class="qr-caption">
          <svg
            viewBox="0 0 16 16"
            width="11"
            height="11"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            aria-hidden="true"
          >
            <path
              d="M10 2h4v4M6 14H2v-4M14 2l-4.5 4.5M2 14l4.5-4.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span>Scan · Enlarge</span>
        </span>
      </span>
    </button>

    <dialog
      bind:this={dialogEl}
      class="qr-dialog"
      aria-labelledby="address-qr-modal-title"
      onclose={handleDialogClose}
    >
      {#if modalOpen}
        <button
          type="button"
          class="qr-backdrop-dismiss"
          tabindex="-1"
          aria-label="Close QR code modal"
          onclick={closeModal}
        ></button>

        <div class="qr-modal-card" role="document">
          <div class="qr-modal-head">
            <div class="qr-modal-title-group">
              <h2 id="address-qr-modal-title">Address QR code</h2>
              <div class="qr-modal-badges">
                {#if formatLabel}
                  <span class="badge">{formatLabel}</span>
                {/if}
                {#if network}
                  <span class="badge dim">{network}</span>
                {/if}
              </div>
            </div>
            <button
              type="button"
              class="qr-close-btn"
              aria-label="Close QR code modal"
              title="Close (Esc)"
              onclick={closeModal}
            >
              <svg
                viewBox="0 0 16 16"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                aria-hidden="true"
              >
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke-linecap="round" />
              </svg>
            </button>
          </div>

          <div class="qr-modal-body">
            <div class="qr-modal-frame">
              <svg
                class="qr-modal-svg"
                viewBox="0 0 {qr.size} {qr.size}"
                width="264"
                height="264"
                shape-rendering="crispEdges"
                role="img"
                aria-label="Enlarged QR code for address {address}"
              >
                <rect width={qr.size} height={qr.size} fill="#ffffff" />
                <path d={qr.pathData} fill="#11131f" />
              </svg>
            </div>

            <div class="qr-modal-address mono" title={address}>{address}</div>

            <div class="qr-modal-actions">
              <button type="button" class="btn primary" onclick={copyAddress}>
                {#if copied}
                  <svg
                    viewBox="0 0 16 16"
                    width="13"
                    height="13"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    aria-hidden="true"
                  >
                    <path d="M3 8.5l3 3 7-7" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                  <span>Copied</span>
                {:else}
                  <svg
                    viewBox="0 0 16 16"
                    width="13"
                    height="13"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.4"
                    aria-hidden="true"
                  >
                    <rect x="5.5" y="5.5" width="8" height="8" rx="1" />
                    <path d="M3 10.5V3.5A1.5 1.5 0 014.5 2h7" stroke-linecap="round" />
                  </svg>
                  <span>Copy address</span>
                {/if}
              </button>

              <button type="button" class="btn ghost" onclick={downloadSvg}>
                <svg
                  viewBox="0 0 16 16"
                  width="13"
                  height="13"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  aria-hidden="true"
                >
                  <path
                    d="M8 2.5v7.5m0 0l-3-3m3 3l3-3M2.5 12.5h11"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                <span>Download SVG</span>
              </button>
            </div>
          </div>
        </div>
      {/if}
    </dialog>
  </div>
{/if}

<style>
  .address-qr {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
  }

  .qr-trigger {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.48rem;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--muted);
    text-align: center;
    transition: color 140ms ease;
  }

  .qr-trigger:hover {
    color: var(--accent);
  }

  .qr-frame {
    display: block;
    padding: 3px;
    background: #ffffff;
    border: 2px solid rgba(255, 255, 255, 0.14);
    border-radius: 5px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
    transition: border-color 140ms ease, box-shadow 140ms ease, transform 140ms ease;
  }

  .qr-trigger:hover .qr-frame,
  .qr-trigger:focus-visible .qr-frame {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px rgba(0, 221, 255, 0.16), 0 4px 12px rgba(0, 0, 0, 0.42);
    transform: translateY(-1px);
  }

  .qr-svg {
    display: block;
    width: 124px;
    height: 124px;
    border-radius: 2px;
  }

  .qr-meta {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.2rem;
  }

  .qr-mobile-title {
    display: none;
    font-size: 0.85rem;
    font-weight: 500;
    color: var(--ink);
  }

  .qr-caption {
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
    font-size: 0.68rem;
    font-weight: 500;
    letter-spacing: 0.02em;
    color: inherit;
    white-space: nowrap;
  }

  .qr-dialog {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: 100%;
    max-height: 100%;
    margin: 0;
    padding: 1rem;
    border: 0;
    background: transparent;
    color: var(--ink);
    overflow: auto;
  }

  .qr-dialog[open] {
    display: grid;
    place-items: center;
  }

  .qr-dialog::backdrop {
    background: rgba(9, 11, 20, 0.78);
    backdrop-filter: blur(4px);
  }

  .qr-backdrop-dismiss {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    border: 0;
    padding: 0;
    background: transparent;
    cursor: default;
  }

  .qr-modal-card {
    position: relative;
    z-index: 1;
    width: min(100%, 396px);
    background: var(--panel);
    border: 1px solid var(--line-2);
    border-radius: var(--radius);
    box-shadow: 0 20px 48px rgba(0, 0, 0, 0.65);
    overflow: hidden;
  }

  .qr-modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.85rem 1rem;
    background: rgba(0, 0, 0, 0.18);
    border-bottom: 1px solid var(--line);
  }

  .qr-modal-title-group {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    flex-wrap: wrap;
    min-width: 0;
  }

  .qr-modal-title-group h2 {
    font-size: 0.96rem;
    font-weight: 500;
    color: var(--ink);
  }

  .qr-modal-badges {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .qr-close-btn {
    display: inline-grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 4px;
    background: transparent;
    color: var(--muted);
    transition: color 120ms ease, background 120ms ease, border-color 120ms ease;
    flex-shrink: 0;
  }

  .qr-close-btn:hover {
    color: var(--ink);
    background: rgba(255, 255, 255, 0.06);
    border-color: var(--line-2);
  }

  .qr-modal-body {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.95rem;
    padding: 1.2rem 1.1rem 1.15rem;
  }

  .qr-modal-frame {
    padding: 6px;
    background: #ffffff;
    border-radius: 6px;
    box-shadow: 0 4px 18px rgba(0, 0, 0, 0.4);
  }

  .qr-modal-svg {
    display: block;
    width: min(264px, calc(100vw - 6rem));
    height: auto;
    aspect-ratio: 1;
    border-radius: 2px;
  }

  .qr-modal-address {
    width: 100%;
    padding: 0.65rem 0.75rem;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: 4px;
    font-size: 0.76rem;
    line-height: 1.5;
    color: var(--ink-2);
    text-align: center;
    word-break: break-all;
    user-select: all;
  }

  .qr-modal-actions {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.6rem;
    width: 100%;
    flex-wrap: wrap;
  }

  .qr-modal-actions .btn {
    flex: 1 1 140px;
  }

  @media (max-width: 1080px) {
    .address-qr {
      justify-content: flex-start;
    }

    .qr-trigger {
      flex-direction: row;
      gap: 0.95rem;
      text-align: left;
    }

    .qr-svg {
      width: 96px;
      height: 96px;
    }

    .qr-meta {
      align-items: flex-start;
      gap: 0.25rem;
    }

    .qr-mobile-title {
      display: block;
    }
  }
</style>
