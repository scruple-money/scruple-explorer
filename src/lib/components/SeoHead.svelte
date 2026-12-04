<script>
  import { base } from '$app/paths';
  import { page } from '$app/state';

  let {
    title,
    description,
    path = null,
    type = 'website',
    noindex = false,
    jsonLd = null
  } = $props();

  let origin = $derived(
    (page.data?.siteOrigin || 'https://explorer.scruple.money').replace(/\/+$/, '')
  );
  let isTestnet = $derived(base === '/testnet' || page.data?.info?.network === 'testnet');
  let siteName = $derived(isTestnet ? 'Scruple Testnet Explorer' : 'Scruple Explorer');
  let ogImageFile = $derived(isTestnet ? '/og-image-testnet.png' : '/og-image.png');
  let imageUrl = $derived(`${origin}${base}${ogImageFile}`);
  let imageAlt = $derived(
    isTestnet
      ? 'Scruple Testnet Explorer — Live post-quantum UTXO chain telemetry for XSL testnet.'
      : 'Scruple Block Explorer — Live post-quantum UTXO chain telemetry for XSL (℈).'
  );

  let canonicalUrl = $derived.by(() => {
    const rawPath = path ?? page.url.pathname;
    if (rawPath.startsWith('http://') || rawPath.startsWith('https://')) return rawPath;
    const normalized = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
    return `${origin}${normalized}`;
  });

  let robotsContent = $derived(noindex ? 'noindex, follow' : 'index, follow');

  let jsonLdScript = $derived.by(() => {
    if (!jsonLd) return '';
    const json = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
    return `<script type="application/ld+json">${json}<\/script>`;
  });
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
  <meta name="robots" content={robotsContent} />
  <link rel="canonical" href={canonicalUrl} />

  <meta property="og:site_name" content={siteName} />
  <meta property="og:locale" content="en_US" />
  <meta property="og:type" content={type} />
  <meta property="og:url" content={canonicalUrl} />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={description} />
  <meta property="og:image" content={imageUrl} />
  <meta property="og:image:secure_url" content={imageUrl} />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content={imageAlt} />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content={title} />
  <meta name="twitter:description" content={description} />
  <meta name="twitter:image" content={imageUrl} />
  <meta name="twitter:image:alt" content={imageAlt} />

  {#if jsonLdScript}
    {@html jsonLdScript}
  {/if}
</svelte:head>
