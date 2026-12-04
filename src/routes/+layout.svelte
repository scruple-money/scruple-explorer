<script>
  import '../app.css';
  import Header from '$lib/components/Header.svelte';
  import Footer from '$lib/components/Footer.svelte';

  let { data, children } = $props();
</script>

<a class="skip" href="#main">Skip to content</a>
<Header info={data.info} offline={data.offline} />
<main id="main">
  {@render children()}
</main>
<Footer info={data.info} />
