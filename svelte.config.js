import adapter from '@sveltejs/adapter-node';

/** @type {import('@sveltejs/kit').Config} */
const config = {
  kit: {
    // Set SCRUPLE_BASE_PATH=/testnet to serve the explorer under a subpath.
    paths: {
      base: process.env.SCRUPLE_BASE_PATH || '',
      // Emit absolute /testnet/... URLs so the explorer can be served at
      // /testnet without a trailing-slash redirect.
      relative: false
    },
    adapter: adapter({ out: 'build' })
  }
};

export default config;
