import * as THREE from 'three';

/**
 * Procedural cyberpunk 3D model builders for recognizable Scruple ecosystem entities:
 * - Federated eCash Bank Fortress (neoclassical columns, vault door, neon pediment)
 * - Guardian Key-Tower Sentinels (armored pillar + floating 3D cryptographic key)
 * - 3D Interlocking Multisig Chain + Padlock Hub (chaining L2 Mint to L1 Blockchain)
 * - RandomX Mining Server Racks & Solo CPU Chip Heatsink Rig
 * - Recognizable Wallet hardware (Smartphones, POS Terminal, Desktop Monitors, Browser Window, eCash Note)
 * - Ecosystem App structures (Server Tower, Radar Dish, Broadcast Tower, Exchange Pillars, Faucet)
 */

function darkHullMat(tint = '#14192e', emissive = '#0a0f24', emissiveIntensity = 0.25) {
  return new THREE.MeshStandardMaterial({
    color: tint,
    emissive,
    emissiveIntensity,
    metalness: 0.72,
    roughness: 0.26
  });
}

function neonMat(hex, intensity = 1.15) {
  return new THREE.MeshStandardMaterial({
    color: '#eef6ff',
    emissive: hex,
    emissiveIntensity: intensity,
    metalness: 0.3,
    roughness: 0.2
  });
}

function addNeonEdges(mesh, hex, opacity = 0.7) {
  const edges = new THREE.EdgesGeometry(mesh.geometry);
  const line = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({
      color: hex,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending
    })
  );
  mesh.add(line);
  return line;
}

/**
 * Build a Cyberpunk Federated Vault Bank Fortress for a Layer-2 eCash Mint.
 * Features stepped obsidian plinth, 6 glowing fluted columns, recessed glass vault chamber,
 * spinning circular mechanical vault door with wheel spokes, and a triangular neon pediment.
 */
export function buildCyberVaultBank({ primaryColor = '#c084fc', accentColor = '#38f29c', scale = 1 } = {}) {
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const hull = darkHullMat('#191330', '#1e103d', 0.35);
  const neon = neonMat(primaryColor, 1.15);
  const emerald = neonMat(accentColor, 1.25);

  // Invisible generous hit-box collider so clicking anywhere on the bank selects the Mint cleanly
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 4.4, 4.0),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.y = 0.2;
  root.add(hitMesh);

  // Stepped classical plinth base
  const base1 = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.34, 3.6), hull);
  base1.position.y = -1.65;
  addNeonEdges(base1, primaryColor, 0.65);

  const base2 = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.28, 3.1), hull);
  base2.position.y = -1.34;
  addNeonEdges(base2, primaryColor, 0.45);
  root.add(base1, base2);

  // Inner vault chamber core (frosted translucent violet-obsidian body)
  const hall = new THREE.Mesh(
    new THREE.BoxGeometry(3.0, 2.25, 2.1),
    new THREE.MeshStandardMaterial({
      color: '#1f1242',
      emissive: primaryColor,
      emissiveIntensity: 0.32,
      metalness: 0.55,
      roughness: 0.22,
      transparent: true,
      opacity: 0.88
    })
  );
  hall.position.y = -0.05;
  addNeonEdges(hall, primaryColor, 0.85);
  root.add(hall);

  // 6 Cyberpunk Fluted Bank Columns (4 across the front facade, 2 on the back corners)
  const colGeo = new THREE.CylinderGeometry(0.16, 0.19, 2.35, 8);
  const capGeo = new THREE.BoxGeometry(0.46, 0.16, 0.46);
  const colCoords = [
    [-1.65, 1.28],
    [-0.65, 1.28],
    [0.65, 1.28],
    [1.65, 1.28],
    [-1.65, -1.22],
    [1.65, -1.22]
  ];
  for (const [cx, cz] of colCoords) {
    const col = new THREE.Mesh(colGeo, hull);
    col.position.set(cx, -0.02, cz);
    addNeonEdges(col, primaryColor, 0.55);

    const capTop = new THREE.Mesh(capGeo, neon);
    capTop.position.set(cx, 1.15, cz);
    const capBot = new THREE.Mesh(capGeo, hull);
    capBot.position.set(cx, -1.16, cz);
    root.add(col, capTop, capBot);
  }

  // Entablature beam + Triangular Classical Bank Pediment Roof
  const beam = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.32, 3.3), hull);
  beam.position.y = 1.32;
  addNeonEdges(beam, primaryColor, 0.8);
  root.add(beam);

  // Symmetric classical triangular Bank Pediment Roof (clean extruded gable prism)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-2.3, 0);
  roofShape.lineTo(2.3, 0);
  roofShape.lineTo(0, 1.12);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: 3.3,
    bevelEnabled: false
  });
  roofGeo.translate(0, 0, -1.65);
  const roof = new THREE.Mesh(roofGeo, hull);
  roof.position.y = 1.48;
  addNeonEdges(roof, primaryColor, 0.92);
  root.add(roof);

  // Glowing STARK Diamond Crest centered on the front pediment triangle
  const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), emerald);
  crest.position.set(0, 1.98, 1.72);
  root.add(crest);

  // Iconic Circular Mechanical Bank Vault Door recessed on the front facade
  const vaultDoorGroup = new THREE.Group();
  vaultDoorGroup.position.set(0, -0.08, 1.14);
  root.add(vaultDoorGroup);

  const doorFrame = new THREE.Mesh(
    new THREE.TorusGeometry(0.76, 0.1, 12, 32),
    neonMat(primaryColor, 1.1)
  );
  const doorPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.72, 0.14, 24),
    darkHullMat('#21193b', '#3b1c7a', 0.45)
  );
  doorPlate.rotation.x = Math.PI / 2;
  vaultDoorGroup.add(doorFrame, doorPlate);

  // Spinning vault locking wheel with 4 spokes + central emerald core
  const vaultWheel = new THREE.Group();
  vaultWheel.position.z = 0.12;
  vaultDoorGroup.add(vaultWheel);

  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 8, 24), emerald);
  vaultWheel.add(wheelRim);
  const spokeGeo = new THREE.BoxGeometry(0.8, 0.055, 0.055);
  const spoke1 = new THREE.Mesh(spokeGeo, emerald);
  const spoke2 = new THREE.Mesh(spokeGeo, emerald);
  spoke2.rotation.z = Math.PI / 2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 12), neon);
  hub.rotation.x = Math.PI / 2;
  vaultWheel.add(spoke1, spoke2, hub);

  // Subtle Merkle circuit halo orbiting the bank base
  const baseHalo = new THREE.Mesh(
    new THREE.TorusGeometry(2.85, 0.025, 8, 64),
    new THREE.MeshBasicMaterial({
      color: primaryColor,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending
    })
  );
  baseHalo.rotation.x = Math.PI / 2;
  baseHalo.position.y = -1.75;
  root.add(baseHalo);

  return {
    root,
    hitMesh,
    vaultWheel,
    crest,
    hallMat: hall.material,
    doorFrameMat: doorFrame.material
  };
}

/**
 * Build a Guardian Cryptographic Key-Sentinel (armored hexagonal turret + spinning 3D Key emblem).
 */
export function buildGuardianSentinel({ online = true } = {}) {
  const root = new THREE.Group();
  const statusColor = online ? '#38f29c' : '#ff5a67';
  const accentColor = online ? '#e879f9' : '#fb7185';

  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.65, 1.75, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  root.add(hitMesh);

  // Armored hexagonal sentinel tower base
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.44, 0.92, 6),
    darkHullMat('#1b1633', '#2e1065', 0.35)
  );
  pillar.position.y = -0.25;
  addNeonEdges(pillar, accentColor, 0.78);
  root.add(pillar);

  // Glowing status ring
  const ringMat = new THREE.MeshBasicMaterial({
    color: statusColor,
    transparent: true,
    opacity: 0.85
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.032, 8, 24), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.58;
  root.add(ring);

  // Floating 3D Cryptographic Key hovering above the sentinel turret
  const keyGroup = new THREE.Group();
  keyGroup.position.y = 0.56;
  root.add(keyGroup);

  const keyMat = neonMat(accentColor, online ? 1.2 : 0.5);
  const keyBow = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.05, 8, 18), keyMat);
  keyBow.position.y = 0.16;
  const keyShaft = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.36, 0.06), keyMat);
  keyShaft.position.y = -0.14;
  const tooth1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.06), keyMat);
  tooth1.position.set(0.08, -0.2, 0);
  const tooth2 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 0.06), keyMat);
  tooth2.position.set(0.065, -0.3, 0);
  keyGroup.add(keyBow, keyShaft, tooth1, tooth2);

  return { root, hitMesh, keyGroup, keyMat, ring };
}

/**
 * Build a literal 3D Interlocking Multisig Chain + Central xsl2: 4-of-5 Padlock Hub
 * physically tethering the eCash Mint Bank to the L1 Blockchain Sphere!
 */
export function buildMultisigChainBridge({
  from,
  to,
  color = '#00ddff',
  accentColor = '#c084fc',
  linkCount = 15,
  sag = -1.2,
  showPadlock = true
}) {
  const group = new THREE.Group();

  const linkMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    emissive: color,
    emissiveIntensity: 0.72,
    metalness: 0.82,
    roughness: 0.18
  });

  // Elongated torus looks like a classic heavy forged steel chain link
  const linkGeo = new THREE.TorusGeometry(0.32, 0.085, 8, 18);
  linkGeo.scale(1.45, 0.85, 1.0);

  const links = [];
  for (let i = 0; i < linkCount; i += 1) {
    const mesh = new THREE.Mesh(linkGeo, linkMat);
    group.add(mesh);
    links.push(mesh);
  }

  // Central Multisig Vault Padlock (4-of-5 xsl2: threshold lock clamping the chain!)
  let padlockGroup = null;
  let padlockHitMesh = null;
  const lockPins = [];
  if (showPadlock) {
    padlockGroup = new THREE.Group();
    group.add(padlockGroup);

    padlockHitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 2.0, 1.2),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    padlockGroup.add(padlockHitMesh);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 1.08, 0.56),
      darkHullMat('#191f38', '#0c4a6e', 0.45)
    );
    body.position.y = -0.22;
    addNeonEdges(body, '#ffd43b', 0.92);
    padlockGroup.add(body);

    // Metallic U-shackle clamping around the chain
    const shackle = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.095, 10, 24, Math.PI),
      neonMat('#ffd43b', 1.0)
    );
    shackle.position.y = 0.3;
    padlockGroup.add(shackle);

    // 5 Glowing Multisig Signature Pins across the front of the padlock (4 active gold/emerald + 1 standby)
    const pinGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.14, 10);
    pinGeo.rotateX(Math.PI / 2);
    for (let k = 0; k < 5; k += 1) {
      const pMat = neonMat(k < 4 ? '#38f29c' : '#939bb4', k < 4 ? 1.3 : 0.35);
      const pin = new THREE.Mesh(pinGeo, pMat);
      pin.position.set(-0.38 + k * 0.19, -0.22, 0.31);
      padlockGroup.add(pin);
      lockPins.push({ mesh: pin, mat: pMat });
    }
  }

  // Animated glowing transfer packets gliding along the chain (Deposits L1->L2 & Melts L2->L1)
  const depositPackets = [];
  const meltPackets = [];
  const pktGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
  const depMat = neonMat('#00ddff', 1.4);
  const meltMat = neonMat(accentColor, 1.4);

  for (let i = 0; i < 4; i += 1) {
    const dm = new THREE.Mesh(pktGeo, depMat);
    const mm = new THREE.Mesh(pktGeo, meltMat);
    group.add(dm, mm);
    depositPackets.push({ mesh: dm, phase: i / 4 });
    meltPackets.push({ mesh: mm, phase: (i + 0.5) / 4 });
  }

  const curve = new THREE.QuadraticBezierCurve3(from.clone(), new THREE.Vector3(), to.clone());
  const tangent = new THREE.Vector3();
  const xAxis = new THREE.Vector3(1, 0, 0);
  const quat = new THREE.Quaternion();
  const twistQuat = new THREE.Quaternion();

  function rebuildCurve(newFrom, newTo) {
    const mid = newFrom.clone().lerp(newTo, 0.5);
    mid.y += sag;
    curve.v0.copy(newFrom);
    curve.v1.copy(mid);
    curve.v2.copy(newTo);

    for (let i = 0; i < links.length; i += 1) {
      const u = (i + 0.5) / links.length;
      const mesh = links[i];
      curve.getPoint(u, mesh.position);
      curve.getTangent(u, tangent).normalize();
      quat.setFromUnitVectors(xAxis, tangent);
      mesh.quaternion.copy(quat);
      // Alternate every other chain link by 90 degrees around its axis so they interlock!
      if (i % 2 === 1) {
        twistQuat.setFromAxisAngle(xAxis, Math.PI / 2);
        mesh.quaternion.multiply(twistQuat);
      }
    }

    if (padlockGroup) {
      curve.getPoint(0.5, padlockGroup.position);
      padlockGroup.position.y -= 0.12;
    }
  }

  rebuildCurve(from, to);

  return {
    group,
    curve,
    padlockGroup,
    padlockHitMesh,
    lockPins,
    linkMat,
    setEndpoints: rebuildCurve,
    update(time, speedBoost = 1, activePinSubset = [0, 1, 2, 3]) {
      for (const p of depositPackets) {
        const u = (p.phase + time * 0.22 * speedBoost) % 1;
        curve.getPoint(u, p.mesh.position);
        p.mesh.position.y += 0.42;
        p.mesh.rotation.y = time * 2.0;
      }
      for (const p of meltPackets) {
        const u = 1 - ((p.phase + time * 0.19 * speedBoost) % 1);
        curve.getPoint(u, p.mesh.position);
        p.mesh.position.y -= 0.42;
        p.mesh.rotation.y = -time * 2.0;
      }
      if (padlockGroup) {
        padlockGroup.rotation.z = Math.sin(time * 1.4) * 0.05;
        lockPins.forEach((pin, idx) => {
          const active = activePinSubset.includes(idx);
          pin.mat.emissive.set(active ? '#38f29c' : '#475569');
          pin.mat.emissiveIntensity = active ? 1.35 : 0.25;
        });
      }
    },
    setHighlighted(isHighlighted, isDimmed) {
      linkMat.emissiveIntensity = isHighlighted ? 1.35 : isDimmed ? 0.2 : 0.72;
    }
  };
}

/**
 * Build a Cyberpunk Mining Pool Server Rig Array (scaled by live network hashrate share).
 * Looks like an industrial cyber-mining rack tower with blinking hash-blade LEDs and an assembling block dock!
 */
export function buildMiningPoolRig({ color = '#ff9f00', scale = 1 } = {}) {
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 1.9, 1.4),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  root.add(hitMesh);

  const hull = darkHullMat('#161b2e', '#1e1b2e', 0.3);
  const stripMat = neonMat(color, 1.25);

  // Twin industrial server rack chassis
  const rackMain = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.35, 0.72), hull);
  addNeonEdges(rackMain, color, 0.72);
  root.add(rackMain);

  const rackSide = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.95, 0.62), hull);
  rackSide.position.set(0.68, -0.2, 0);
  addNeonEdges(rackSide, color, 0.52);
  root.add(rackSide);

  // 4 horizontal neon hash-blade LED bars across front of main rack
  const ledBars = [];
  const barGeo = new THREE.BoxGeometry(0.76, 0.075, 0.06);
  for (let i = 0; i < 4; i += 1) {
    const bar = new THREE.Mesh(barGeo, stripMat.clone());
    bar.position.set(0, -0.4 + i * 0.26, 0.37);
    root.add(bar);
    ledBars.push(bar);
  }

  // Top holographic spinning cooling/hash turbine ring
  const turbine = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.035, 8, 24),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.78 })
  );
  turbine.rotation.x = Math.PI / 2;
  turbine.position.y = 0.8;
  root.add(turbine);

  // Wireframe "block-in-progress" cube being hashed above the rig!
  const candidateBlock = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.32, 0.32),
    new THREE.MeshBasicMaterial({
      color,
      wireframe: true,
      transparent: true,
      opacity: 0.82
    })
  );
  candidateBlock.position.y = 1.15;
  root.add(candidateBlock);

  return { root, hitMesh, ledBars, turbine, candidateBlock };
}

/**
 * Build the Solo CPU Miners Hub — a Cyberpunk RandomX CPU Processor & Heatsink Tower
 * with gold-pin circuit substrate and an active forged-block cube hovering above it!
 */
export function buildSoloCpuRig() {
  const root = new THREE.Group();

  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 1.9, 2.1),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  root.add(hitMesh);

  // Square PCB substrate with golden pin border
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.16, 1.75),
    darkHullMat('#1a2234', '#451a03', 0.35)
  );
  pcb.position.y = -0.35;
  addNeonEdges(pcb, '#ff9f00', 0.9);
  root.add(pcb);

  // Metallic CPU Heat Spreader / Silicon Die core
  const die = new THREE.Mesh(
    new THREE.BoxGeometry(1.02, 0.28, 1.02),
    darkHullMat('#252b45', '#92400e', 0.45)
  );
  die.position.y = -0.14;
  addNeonEdges(die, '#ffd43b', 0.95);
  root.add(die);

  // Stacked glowing Heatsink Fins
  for (let i = 0; i < 4; i += 1) {
    const fin = new THREE.Mesh(
      new THREE.BoxGeometry(1.25 - i * 0.12, 0.06, 1.25 - i * 0.12),
      neonMat('#ff9f00', 0.75 + i * 0.12)
    );
    fin.position.y = 0.08 + i * 0.16;
    root.add(fin);
  }

  // Spinning golden RandomX hash halo
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(1.18, 0.036, 8, 36),
    new THREE.MeshBasicMaterial({ color: '#ffd43b', transparent: true, opacity: 0.72 })
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.2;
  root.add(halo);

  // Wireframe candidate block forging above the CPU
  const candidateBlock = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.46, 0.46),
    new THREE.MeshBasicMaterial({
      color: '#ffd43b',
      wireframe: true,
      transparent: true,
      opacity: 0.9
    })
  );
  candidateBlock.position.y = 1.05;
  root.add(candidateBlock);

  return { root, hitMesh, halo, candidateBlock };
}

/**
 * Build recognizable cyberpunk hardware silhouettes for every Scruple wallet!
 * - `scruple-android`, `garner-wallet`: Glowing Smartphone
 * - `scruple-pay`: Point-of-Sale Merchant Checkout Terminal
 * - `scruple-cash`: Holographic eCash Bearer Note / Hardware Key Token
 * - `scruple-core`, `scruple-wallet`: Desktop Workstation Monitor / Vault Console
 * - `scruple-chrome`: Translucent Browser Extension Window Frame
 */
export function buildCyberWallet(wallet) {
  const root = new THREE.Group();
  const color = wallet.color || '#00ddff';
  const isDual = wallet.rail === 'dual';
  const hull = darkHullMat('#141b33', '#0f172a', 0.35);

  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 1.65, 1.2),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  root.add(hitMesh);

  if (wallet.id === 'scruple-android' || wallet.id === 'garner-wallet') {
    // Sleek Cyberpunk Smartphone
    const phoneBody = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.38, 0.12), hull);
    addNeonEdges(phoneBody, color, 0.9);
    root.add(phoneBody);

    // Split dual-rail glowing screen (Cyan top + Violet bottom) for Scruple Android, pure Cyan for Garner
    if (isDual) {
      const topScr = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.56), neonMat('#00ddff', 1.05));
      topScr.position.set(0, 0.31, 0.068);
      const botScr = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.56), neonMat('#c084fc', 1.1));
      botScr.position.set(0, -0.29, 0.068);
      root.add(topScr, botScr);
    } else {
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 1.16), neonMat(color, 1.0));
      scr.position.set(0, 0, 0.068);
      root.add(scr);
    }
  } else if (wallet.id === 'scrumple' || wallet.id === 'garner-extension') {
    // Browser Extension Window (Scrumple dual-rail / Garner Extension privacy shield)
    const isDualExt = wallet.id === 'scrumple';
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.98, 0.1), hull);
    addNeonEdges(win, color, 0.92);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.17, 0.11), neonMat(color, 0.7));
    bar.position.y = 0.38;
    root.add(win, bar);

    // Window control dots
    for (let i = 0; i < 3; i += 1) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), neonMat(color, 0.9));
      dot.position.set(-0.54 + i * 0.11, 0.38, 0.09);
      root.add(dot);
    }

    if (isDualExt) {
      // Split dual-rail extension panes + SQIsign Round-3 hexagonal sigil
      const topScr = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.35), neonMat('#00ddff', 0.95));
      topScr.position.set(0, 0.06, 0.06);
      const botScr = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.31), neonMat('#c084fc', 1.0));
      botScr.position.set(0, -0.27, 0.06);
      const sigil = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 6), neonMat('#38f29c', 1.25));
      sigil.rotation.x = Math.PI / 2;
      sigil.position.set(0, -0.27, 0.1);
      root.add(topScr, botScr, sigil);
    } else {
      // Privacy shield pane + slashed-eye privacy glyph
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.66), neonMat(color, 0.85));
      pane.position.set(0, -0.08, 0.06);
      root.add(pane);
      const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.36, 0.08, 6), neonMat('#eef6ff', 1.05));
      shield.rotation.x = Math.PI / 2;
      shield.position.set(0, -0.08, 0.1);
      const slash = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.06), neonMat('#0ea5e9', 1.2));
      slash.rotation.z = -0.7;
      slash.position.set(0, -0.08, 0.14);
      root.add(shield, slash);
    }
  } else if (wallet.id === 'scruple-pay') {
    // Merchant POS Checkout Terminal (angled kiosk + base)
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.24, 0.88), hull);
    base.position.y = -0.45;
    addNeonEdges(base, '#2dd4bf', 0.85);

    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.45, 0.26), hull);
    stand.position.set(0, -0.18, -0.1);

    const screenFrame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.78, 0.12), hull);
    screenFrame.position.set(0, 0.26, 0.02);
    screenFrame.rotation.x = -0.28;
    addNeonEdges(screenFrame, '#c084fc', 0.9);

    const qrScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.62), neonMat('#2dd4bf', 1.1));
    qrScreen.position.set(0, 0, 0.07);
    screenFrame.add(qrScreen);

    root.add(base, stand, screenFrame);
  } else if (wallet.id === 'scruple-cash') {
    // Holographic eCash Bearer Note (`scashA...` cyber banknote + STARK seal)
    const noteBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 0.84, 0.1),
      new THREE.MeshStandardMaterial({
        color: '#2c1354',
        emissive: '#9339f4',
        emissiveIntensity: 0.75,
        metalness: 0.55,
        roughness: 0.18
      })
    );
    addNeonEdges(noteBody, '#e879f9', 0.95);
    const seal = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), neonMat('#38f29c', 1.35));
    seal.position.z = 0.08;
    const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.66, 0.12), neonMat('#e879f9', 1.2));
    stripL.position.x = -0.5;
    const stripR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.66, 0.12), neonMat('#e879f9', 1.2));
    stripR.position.x = 0.5;
    root.add(noteBody, seal, stripL, stripR);
  } else if (wallet.id === 'scruple-chrome') {
    // Translucent Browser Extension Window with 3 glowing window dots
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.94, 0.1), hull);
    addNeonEdges(win, color, 0.92);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.18, 0.11), neonMat(color, 0.7));
    bar.position.y = 0.36;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.6), neonMat(color, 0.95));
    pane.position.set(0, -0.08, 0.06);
    root.add(win, bar, pane);
  } else {
    // Desktop Workstation Monitor + Base (Scruple Core / Scruple Wallet)
    const monitor = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.88, 0.14), hull);
    monitor.position.y = 0.16;
    addNeonEdges(monitor, color, 0.9);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.72), neonMat(color, 0.95));
    screen.position.set(0, 0.16, 0.08);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.16), hull);
    neck.position.y = -0.4;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.09, 0.44), hull);
    foot.position.y = -0.58;
    addNeonEdges(foot, color, 0.65);
    root.add(monitor, screen, neck, foot);
  }

  // Subtle dual-rail orbiting ring indicator for Dual-Rail wallets
  if (isDual) {
    const dualRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.98, 0.025, 8, 32),
      new THREE.MeshBasicMaterial({ color: '#38f29c', transparent: true, opacity: 0.62 })
    );
    dualRing.rotation.x = Math.PI / 2.2;
    dualRing.position.y = -0.72;
    root.add(dualRing);
  }

  return { root, hitMesh };
}

/**
 * Build recognizable cyberpunk silhouettes for orbiting Ecosystem Apps.
 */
export function buildCyberApp(app) {
  const root = new THREE.Group();
  const color = app.color || '#38bdf8';
  const hull = darkHullMat('#151c33', '#0f172a', 0.3);
  const neon = neonMat(color, 1.1);

  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 1.5, 1.3),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  root.add(hitMesh);

  let spinner = null;

  if (app.id === 'app-electuary') {
    // Privacy Light-Client Relay Server Tower
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.46, 1.25, 6), hull);
    addNeonEdges(tower, color, 0.85);
    const dish = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 8, 24), neon);
    dish.rotation.x = Math.PI / 2;
    dish.position.y = 0.35;
    root.add(tower, dish);
    spinner = dish;
  } else if (app.id === 'app-explorer') {
    // Telemetry Radar / Block Scanner Dish
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 0.5, 8), hull);
    base.position.y = -0.35;
    const dish = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.42, 16, 1, true), neon);
    dish.rotation.x = Math.PI * 0.72;
    dish.position.y = 0.22;
    root.add(base, dish);
    spinner = dish;
  } else if (app.id === 'app-talk') {
    // Nostr Broadcast Relay Antenna Tower
    const mast = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.35, 4), hull);
    addNeonEdges(mast, color, 0.9);
    const wave1 = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 8, 20), neon);
    wave1.rotation.x = Math.PI / 2;
    wave1.position.y = 0.55;
    const wave2 = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.02, 8, 20), neon);
    wave2.rotation.x = Math.PI / 2;
    wave2.position.y = 0.72;
    root.add(mast, wave1, wave2);
    spinner = wave2;
  } else if (app.id === 'app-scruplex' || app.id === 'app-p2p-trading') {
    // P2P Trading Post: striped market booth + orderbook bars + XSL/BTC swap ring
    const counter = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.42, 0.62), hull);
    counter.position.y = -0.38;
    addNeonEdges(counter, color, 0.85);
    const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 0.14), hull);
    pillarL.position.set(-0.44, 0.22, -0.2);
    addNeonEdges(pillarL, color, 0.7);
    const pillarR = pillarL.clone();
    pillarR.position.x = 0.44;
    root.add(counter, pillarL, pillarR);

    // Striped market awning
    for (let i = 0; i < 5; i += 1) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.21, 0.1, 0.82),
        neonMat(i % 2 === 0 ? color : '#1e293b', i % 2 === 0 ? 0.85 : 0.15)
      );
      stripe.position.set(-0.42 + i * 0.21, 0.78, 0);
      stripe.rotation.x = 0.22;
      root.add(stripe);
    }

    // Holographic orderbook depth bars on the counter
    for (let i = 0; i < 4; i += 1) {
      const h = 0.1 + ((i * 37) % 23) / 60;
      const barMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, h, 0.06),
        neonMat(i % 2 === 0 ? '#38f29c' : '#ff5a67', 1.15)
      );
      barMesh.position.set(-0.28 + i * 0.18, -0.15 + h / 2, 0.33);
      root.add(barMesh);
    }

    // XSL ↔ BTC atomic swap ring with two orbiting coin medallions
    const swapRing = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.045, 8, 28), neon);
    swapRing.position.y = 1.12;
    root.add(swapRing);
    const orbitCoins = new THREE.Group();
    orbitCoins.position.y = 1.12;
    const coinA = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 16), neonMat('#00ddff', 1.25));
    coinA.rotation.x = Math.PI / 2;
    coinA.position.x = 0.5;
    const coinB = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 16), neonMat('#f59e0b', 1.25));
    coinB.rotation.x = Math.PI / 2;
    coinB.position.x = -0.5;
    orbitCoins.add(coinA, coinB);
    root.add(orbitCoins);
    spinner = orbitCoins;
  } else if (app.id === 'app-casino') {
    // Provably Fair Casino: neon slot cabinet + roulette wheel + floating dice
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.25, 0.68), hull);
    cabinet.position.y = -0.05;
    addNeonEdges(cabinet, '#f472b6', 0.95);
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(0.82, 0.24, 0.72),
      neonMat('#f472b6', 1.1)
    );
    crown.position.y = 0.72;

    // Three glowing reel windows
    for (let i = 0; i < 3; i += 1) {
      const reel = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.42, 0.06),
        neonMat(i === 1 ? '#ffd43b' : '#e879f9', 1.05)
      );
      reel.position.set(-0.27 + i * 0.27, 0.12, 0.36);
      root.add(reel);
    }

    // Side lever arm
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.06), neonMat('#f472b6', 1.1));
    lever.position.set(0.58, 0.12, 0);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), neonMat('#ffd43b', 1.3));
    knob.position.set(0.58, 0.48, 0);
    root.add(cabinet, crown, lever, knob);

    // Spinning roulette wheel crown + orbiting dice (spinner group)
    const spinners = new THREE.Group();
    spinners.position.set(0, 1.05, 0);
    const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 8, 28), neonMat('#e879f9', 1.2));
    wheelRim.rotation.x = Math.PI / 2;
    const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.12, 12), neonMat('#ffd43b', 1.25));
    spinners.add(wheelRim, wheelHub);
    for (let i = 0; i < 4; i += 1) {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.035, 0.035),
        neonMat(i % 2 === 0 ? '#f472b6' : '#ffd43b', 1.0)
      );
      spoke.position.set(Math.cos(i * Math.PI * 0.5) * 0.2, 0, Math.sin(i * Math.PI * 0.5) * 0.2);
      spoke.rotation.y = -i * Math.PI * 0.5;
      spinners.add(spoke);
    }
    const die = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.24),
      neonMat('#eef6ff', 1.15)
    );
    die.position.set(0.7, 1.32, 0.2);
    root.add(spinners, die);
    spinner = spinners;
  } else if (app.id === 'app-satoshi-stacks') {
    // Nostr Poker Room: emerald felt table, fanned hole cards, chip stacks & floating spade
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.96, 0.09, 10, 36), hull);
    rim.rotation.x = Math.PI / 2;
    rim.scale.z = 0.66;
    addNeonEdges(rim, '#22c55e', 0.85);
    const felt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 0.9, 0.08, 36),
      new THREE.MeshStandardMaterial({
        color: '#14532d',
        emissive: '#22c55e',
        emissiveIntensity: 0.45,
        metalness: 0.15,
        roughness: 0.75
      })
    );
    felt.scale.z = 0.66;
    root.add(rim, felt);

    // Table legs
    for (let i = 0; i < 4; i += 1) {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.38, 0.09),
        darkHullMat('#141b33', '#0f172a', 0.3)
      );
      leg.position.set(Math.cos(i * Math.PI * 0.5 + 0.78) * 0.62, -0.22, Math.sin(i * Math.PI * 0.5 + 0.78) * 0.4);
      root.add(leg);
    }

    // Fanned hole cards floating above the felt
    const cardFan = new THREE.Group();
    cardFan.position.y = 0.32;
    for (let i = 0; i < 5; i += 1) {
      const card = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.4, 0.025),
        neonMat(i % 2 === 0 ? '#eef6ff' : '#f472b6', 0.85)
      );
      card.position.x = (i - 2) * 0.16;
      card.rotation.z = (i - 2) * 0.17;
      cardFan.add(card);
    }
    root.add(cardFan);

    // Glowing poker chip stacks
    const chipColors = ['#ffd43b', '#f472b6', '#38f29c'];
    for (let s = 0; s < 3; s += 1) {
      for (let c = 0; c < 3 - (s % 2); c += 1) {
        const chip = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.11, 0.055, 14),
          neonMat(chipColors[s], 1.0)
        );
        chip.position.set(-0.52 + s * 0.52, 0.09 + c * 0.065, 0.34);
        root.add(chip);
      }
    }

    // Floating spade medallion above the table
    const spade = new THREE.Group();
    spade.position.y = 1.12;
    const spadeDiamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), neonMat('#22c55e', 1.3));
    const spadeStem = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 8), neonMat('#22c55e', 1.15));
    spadeStem.position.y = -0.28;
    spade.add(spadeDiamond, spadeStem);
    root.add(spade);
    spinner = spade;
  } else if (app.id === 'app-pow-faucet') {
    // WebAssembly RandomX PoW Faucet: cyber spigot + glowing grain drips + WASM cube
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.15, 12), hull);
    pipe.position.set(-0.32, 0.05, 0);
    addNeonEdges(pipe, color, 0.85);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.62, 10), hull);
    spout.rotation.z = Math.PI / 2;
    spout.position.set(0.05, 0.42, 0);
    addNeonEdges(spout, color, 0.8);
    const valve = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 8, 22), neon);
    valve.position.set(-0.32, 0.72, 0);
    root.add(pipe, spout, valve);

    // Three glowing grain droplets dripping from the spout
    for (let i = 0; i < 3; i += 1) {
      const drip = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), neonMat('#34d399', 1.35));
      drip.position.set(0.34, 0.30 - i * 0.22, 0);
      root.add(drip);
    }

    // Wireframe WASM/RandomX cube pulsing under the spout
    const wasm = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.38, 0.38),
      new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.85 })
    );
    wasm.position.set(0.34, -0.12, 0);
    root.add(wasm);
    spinner = wasm;
  } else if (app.id === 'app-payjoin') {
    // Two-party PayJoin: interlocking coin rings + converging arrows + privacy crystal
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.065, 10, 28), neonMat('#a78bfa', 1.15));
    ringA.position.x = -0.24;
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.065, 10, 28), neonMat('#38bdf8', 1.15));
    ringB.position.x = 0.24;
    ringB.rotation.y = Math.PI / 2.4;
    root.add(ringA, ringB);

    // Converging payment arrows
    const arrowA = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 8), neonMat('#a78bfa', 1.2));
    arrowA.rotation.z = -Math.PI / 2;
    arrowA.position.set(-0.68, 0.58, 0);
    const arrowB = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 8), neonMat('#38bdf8', 1.2));
    arrowB.rotation.z = Math.PI / 2;
    arrowB.position.set(0.68, 0.58, 0);
    root.add(arrowA, arrowB);

    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), neonMat('#e9d5ff', 1.25));
    crystal.position.y = 0.88;
    root.add(crystal);
    spinner = crystal;
  } else {
    // Compact Cyber Beacon (Scruple Pools / Graindrop)
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.46, 0.95, 8), hull);
    addNeonEdges(core, color, 0.85);
    const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), neon);
    crown.position.y = 0.68;
    root.add(core, crown);
    spinner = crown;
  }

  return { root, hitMesh, spinner };
}

/**
 * Build recognizable cyberpunk 3D hardware silhouettes for physical Scruple devices.
 * Currently: Scruple × TTGO T-Display ESP32 board (block clock, node sentry, peer map, pay till).
 */
export function buildCyberHardware(hw) {
  const root = new THREE.Group();
  const color = hw.color || '#fbbf24';
  const hull = darkHullMat('#151c33', '#0f172a', 0.3);
  const gold = neonMat('#ffd43b', 0.95);

  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 1.45, 1.1),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  root.add(hitMesh);

  // ESP32 TTGO T-Display PCB board
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.0, 0.1), hull);
  addNeonEdges(pcb, color, 0.88);
  root.add(pcb);

  // Dual-row gold pin headers along top and bottom edges
  const pinGeo = new THREE.BoxGeometry(0.055, 0.1, 0.07);
  for (let i = 0; i < 15; i += 1) {
    const pinTop = new THREE.Mesh(pinGeo, gold);
    pinTop.position.set(-0.7 + i * 0.1, 0.56, 0);
    const pinBot = pinTop.clone();
    pinBot.position.y = -0.56;
    root.add(pinTop, pinBot);
  }

  // ESP32 RF metal shield
  const rfShield = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.46, 0.14), darkHullMat('#252b45', '#451a03', 0.35));
  rfShield.position.set(-0.48, 0.14, 0.1);
  addNeonEdges(rfShield, '#ffd43b', 0.7);
  root.add(rfShield);

  // TFT LCD screen bezel + glowing display
  const screenFrame = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.74, 0.12), darkHullMat('#0b1020', '#0f172a', 0.4));
  screenFrame.position.set(0.3, 0, 0.09);
  addNeonEdges(screenFrame, color, 0.95);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.58), neonMat(color, 1.05));
  screen.position.set(0.3, 0, 0.16);
  root.add(screenFrame, screen);

  // Glowing block-clock glyph (ring + 3 mini block bars) on the TFT display
  const clockRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 20), neonMat('#eef6ff', 1.35));
  clockRing.position.set(0.3, 0.02, 0.17);
  const clockHand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.03), neonMat('#eef6ff', 1.35));
  clockHand.position.set(0.36, 0.02, 0.175);
  const bars = new THREE.Group();
  for (let i = 0; i < 3; i += 1) {
    const b = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.05, 0.03),
      neonMat(i === 0 ? '#38f29c' : i === 1 ? '#ffd43b' : '#f472b6', 1.2)
    );
    b.position.set(0.08 + i * 0.11, -0.16, 0.175);
    bars.add(b);
  }
  root.add(clockRing, clockHand, bars);

  // Radio antenna arc atop the board
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 6), neonMat(color, 1.15));
  antenna.position.set(-0.78, 0.5, 0);
  root.add(antenna);

  const glowHalo = new THREE.Mesh(
    new THREE.TorusGeometry(1.12, 0.025, 8, 40),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending })
  );
  glowHalo.rotation.x = Math.PI / 2;
  glowHalo.position.y = -0.35;
  root.add(glowHalo);

  return { root, hitMesh, spinner: clockRing, clockHand };
}
