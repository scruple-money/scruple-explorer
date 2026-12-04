# Gates: scruple-explorer

OWNS: src/**, scripts/**, static/**, package.json, svelte.config.js, vite.config.js, jsconfig.json, .env.example, README.md, GATES.md

Scope: a SvelteKit block explorer for the Scruple node RPC, with a server-side cookie-auth proxy, live dashboard, blocks, transactions, addresses, mempool, search, and documented setup.

- [x] G1: production build succeeds and emits a runnable adapter-node server
  CHECK: node scripts/verify-build.mjs
  EXPECT: build verification passed
  EVIDENCE: automatic-evidence=v1; definition-sha256=4d83bccd3bd90a6b4603c4581cced030b3ff3b0f0b7a9962c705fbb76072f93b; exit=0; EXPECT=matched; output-sha256=749736634cea452c1893143fe4b222df00b49900af70fa385f5ad824d9be2547; output-bytes=16170; shell=/bin/sh; cwd=/home/barry/Projects/scruple-explorer; path=3395f3a95bb2/28 entries

- [x] G2: unit math formats grains/XSL, compact targets, work, hashrate, fees, and durations correctly
  CHECK: node scripts/verify-units.mjs
  EXPECT: unit verification passed
  EVIDENCE: automatic-evidence=v1; definition-sha256=5b9f1556a36e84d213f11a98b7b8b34c0dfa3b676541d686856f5704445f2ac0; exit=0; EXPECT=matched; output-sha256=f2e82738d34e1826a7a9362d29a6d5a0ba879d7acb169d0c63d88153cec09383; output-bytes=41; shell=/bin/sh; cwd=/home/barry/Projects/scruple-explorer; path=3395f3a95bb2/28 entries

- [x] G3: explorer pages and JSON APIs render live node data without leaking the RPC cookie
  CHECK: node scripts/verify.mjs --pages
  EXPECT: page verification passed
  EVIDENCE: automatic-evidence=v1; definition-sha256=f2a70cac6be310f5dc26787be7f65fcb648225f6ed38a83c3ede28442259a5a7; exit=0; EXPECT=matched; output-sha256=45fbb02807bd218dca4fd40446f0d54b6f21559388da6e34cf2de69034433254; output-bytes=391; shell=/bin/sh; cwd=/home/barry/Projects/scruple-explorer; path=3395f3a95bb2/28 entries

- [x] G4: search resolves block heights, block hashes, txids, and addresses, and rejects unknown input
  CHECK: node scripts/verify.mjs --search
  EXPECT: search verification passed
  EVIDENCE: automatic-evidence=v1; definition-sha256=0e34ba5112508f315ab04d8f9775783370604036cf4649be69974548eab71917; exit=0; EXPECT=matched; output-sha256=9c1d4ee55b6fb5a2f915e32140d01e49ddd638cb2c5cbb69220b72be4c5e4cef; output-bytes=201; shell=/bin/sh; cwd=/home/barry/Projects/scruple-explorer; path=3395f3a95bb2/28 entries

- [x] G5: svelte-check reports no errors
  CHECK: node scripts/verify-check.mjs
  EXPECT: check verification passed
  EVIDENCE: automatic-evidence=v1; definition-sha256=399b7b350221cfcc759b641c678a296a84b135c1f1fc7f67d6807ac9e4b3a16a; exit=0; EXPECT=matched; output-sha256=2f1785c93960674e33011f312ed79c5e19c9da1be40f5a1cac368661873b7f6d; output-bytes=267; shell=/bin/sh; cwd=/home/barry/Projects/scruple-explorer; path=3395f3a95bb2/28 entries

- [x] G6: README documents configuration, RPC requirements, and how to run
  CHECK: node scripts/verify-readme.mjs
  EXPECT: readme verification passed
  EVIDENCE: automatic-evidence=v1; definition-sha256=14d0c06ac75d09a6b4aa63a9c523d7cff1b1006fd4fedfe5fb7daaf18d75881b; exit=0; EXPECT=matched; output-sha256=36bd5ea85a53352dc72cff7e098e091c1f15f2f63084f036bc3750c59aff82d3; output-bytes=27; shell=/bin/sh; cwd=/home/barry/Projects/scruple-explorer; path=3395f3a95bb2/28 entries

- [x] G7: the visual design is reviewed as a mempool.space-style dark explorer on desktop and mobile
  EVIDENCE: Cloned and studied the mempool.space frontend source. Rebuilt the explorer around its visual system: near-black background (#0a0c11), dark navy boxes (#171c2a), cyan links (#00ddff), fee-rate colour ramp, Bootstrap-style badges and buttons, compact icon navigation, and boxed tables. The home page now opens with isometric 3D block cubes (mempool.space block-cube CSS) — brown pending cubes projected from the mempool and fee-coloured mined cubes with height, fee rate, size in MB, tx count, and age. Transaction pages add an inputs→outputs flow diagram; address pages use a balance box; block pages use a header/details box; blocks and mempool pages use size bars and fee-coloured rates. Reviewed headless Chromium screenshots at 1440px and 390px against testnet. Verified pending and confirmed cubes (block 15: 3 tx, 0.000808 MB, 293 gr/B), the masonry dashboard, tx flow, address balance box, and responsive layouts.
