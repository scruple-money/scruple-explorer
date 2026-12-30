import * as THREE from 'three';

/**
 * Procedural cyberpunk 3D model builders for recognizable Scruple ecosystem entities:
 * - Federated eCash Bank Fortress (neoclassical columns, vault door, neon pediment)
 * - Guardian Key-Tower Sentinels (armored pillar + floating 3D cryptographic key)
 * - 3D Interlocking Multisig Chain + Padlock Hub (chaining L2 Mint to L1 Blockchain)
 * - Sterling Scruple Cyberpunk Guy Fawkes Mask (sculpted metallic faceplate, cyber optics, ZK-STARK halos)
 * - SIP-0303 Trustless ZK-STARK Vault Bridge (helical encrypted tunnel + STARK verifier gate)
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

// ============================================================================
// Sterling Scruple — Sculpted 3D Cyberpunk Guy Fawkes Mask & SIP-0303 ZK Bridge
// ============================================================================

function gfSmoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Aristocratic Guy Fawkes mask half-width as a function of normalized height ny in [-1, 1].
 */
function gfMaskHalfWidth(ny) {
  if (ny >= 1 || ny <= -1) return 0;
  const oval = Math.sqrt(Math.max(0, 1 - ny * ny));
  const cheekFlare = 0.085 * Math.exp(-Math.pow((ny - 0.14) / 0.27, 2));
  const chinTaper = ny < 0 ? 1 - 0.27 * Math.pow(-ny, 1.42) : 1 - 0.05 * ny * ny;
  return 1.24 * oval * chinTaper + cheekFlare * oval;
}

/**
 * Iconic arched Guy Fawkes eyebrow centerline y(ax) for ax = |x| in [0.12, 0.99].
 */
function gfBrowY(ax) {
  const t = Math.max(0, Math.min(1, (ax - 0.13) / 0.85));
  return 0.54 + 0.22 * Math.sin(Math.pow(t, 0.82) * Math.PI) - 0.03 * t;
}

/**
 * Iconic upturned Guy Fawkes smirk centerline y(ax) for ax = |x| in [0, 0.58].
 */
function gfMouthY(ax) {
  const u = Math.min(1, ax / 0.56);
  return -0.66 + 0.24 * Math.pow(u, 2.0);
}

/**
 * Evaluate whether (x, y) lies inside either sculpted almond eye cutout.
 * Returns normalized distance (< 1 means strictly inside the cutout opening).
 */
function gfEyeCutoutMetric(x, y) {
  const ax = Math.abs(x);
  const dx = ax - 0.455;
  const dy = y - 0.345;
  const tilt = 0.135;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  // Tilt outer corner slightly upward for the cunning Guy Fawkes expression
  const ex = dx * cosT + dy * sinT;
  const ey = -dx * sinT + dy * cosT;
  const rx = 0.245;
  const u = ex / rx;
  if (Math.abs(u) >= 0.995) return 2.0;
  const arch = Math.pow(Math.max(0, 1 - u * u), 0.78);
  const yTop = 0.092 * arch;
  const yBot = -0.056 * Math.pow(Math.max(0, 1 - u * u), 0.88);
  if (ey > 0) return ey / Math.max(0.001, yTop);
  return ey / Math.min(-0.001, yBot);
}

/**
 * Analytical sculpted 3D surface depth z(x, y) for the Guy Fawkes faceplate.
 * All mounted sculptural details (eyebrows, handlebar mustache, goatee, eye bezels,
 * tech panel seams, cheek circuits) query this function for millimeter-perfect conformity.
 */
function gfMaskSurfaceZ(x, y) {
  const ax = Math.abs(x);

  // 1. Curved wearable mask wrap dome
  const rx = x / 1.44;
  const ry = (y - 0.04) / 2.22;
  const dome = Math.sqrt(Math.max(0.015, 1 - 0.85 * rx * rx - 0.6 * ry * ry));
  let z = 0.94 * dome - 0.24;

  // 2. Subtle forehead dome & temple planar bevels
  z += 0.055 * Math.exp(-Math.pow(ax / 0.72, 2) - Math.pow((y - 1.05) / 0.45, 2));
  z -= 0.05 * Math.exp(-Math.pow((ax - 0.95) / 0.22, 2) - Math.pow((y - 0.68) / 0.34, 2));

  // 3. Arched supraorbital brow ridge + intense inner glabella crease
  const browWin = gfSmoothstep(0.08, 0.2, ax) * (1 - gfSmoothstep(0.86, 1.06, ax));
  const yB = gfBrowY(ax);
  z += 0.095 * browWin * Math.exp(-Math.pow((y - yB) / 0.115, 2));
  z -= 0.032 * Math.exp(-Math.pow(ax / 0.09, 2) - Math.pow((y - 0.56) / 0.16, 2));

  // 4. Deep recessed orbital sockets + sculpted upper/lower eyelid hoods
  {
    const dx = ax - 0.455;
    const dy = y - 0.345;
    const cosT = Math.cos(0.135);
    const sinT = Math.sin(0.135);
    const ex = dx * cosT + dy * sinT;
    const ey = -dx * sinT + dy * cosT;
    z -= 0.20 * Math.exp(-Math.pow(ex / 0.32, 2) - Math.pow(ey / 0.20, 2));
    // Sculpted upper lid crest & lower orbital ridge framing the eye slit
    z += 0.048 * Math.exp(-Math.pow(ex / 0.26, 2) - Math.pow((ey - 0.125) / 0.055, 2));
    z += 0.036 * Math.exp(-Math.pow(ex / 0.25, 2) - Math.pow((ey + 0.105) / 0.055, 2));
  }

  // 5. Prominent aristocratic aquiline nose (sharp bridge, refined tip, nostril flares)
  if (y > -0.38 && y < 0.56) {
    const nyNose = Math.max(0, Math.min(1, (0.48 - y) / 0.66));
    const widthNose = 0.092 + 0.068 * Math.pow(nyNose, 1.25);
    let profile = 0;
    if (y >= -0.18) {
      const up = gfSmoothstep(0.54, 0.36, y);
      const bump = 0.055 * Math.exp(-Math.pow((y - 0.14) / 0.16, 2));
      profile = up * (0.09 + 0.31 * Math.pow(nyNose, 0.88) + bump);
    } else {
      // Crisp underside drop beneath the nose tip into the philtrum
      const down = gfSmoothstep(-0.34, -0.18, y);
      profile = 0.40 * Math.pow(down, 1.45);
    }
    z += profile * Math.exp(-Math.pow(ax / widthNose, 2.2));

    // Sculpted nostril alae (flares)
    z += 0.095 * Math.exp(-Math.pow((ax - 0.145) / 0.072, 2) - Math.pow((y + 0.19) / 0.072, 2));
    // Subtle dark nostril indentations underneath
    z -= 0.045 * Math.exp(-Math.pow((ax - 0.095) / 0.042, 2) - Math.pow((y + 0.245) / 0.036, 2));
  }
  // Subtle philtrum dimple between nose and upper lip
  z -= 0.025 * Math.exp(-Math.pow(ax / 0.055, 2) - Math.pow((y + 0.36) / 0.085, 2));

  // 6. High rounded Guy Fawkes apple cheekbones & deep smiling nasolabial folds
  z += 0.185 * Math.exp(-Math.pow((ax - 0.62) / 0.33, 2) - Math.pow((y - 0.03) / 0.27, 2));
  z += 0.125 * Math.exp(-Math.pow((ax - 0.64) / 0.27, 2) - Math.pow((y + 0.28) / 0.26, 2));
  if (y < -0.1 && y > -0.88) {
    const foldT = Math.max(0, Math.min(1, (-0.12 - y) / 0.72));
    const xf = 0.22 + 0.49 * Math.pow(foldT, 0.74);
    const foldWin = gfSmoothstep(-0.86, -0.72, y) * gfSmoothstep(-0.1, -0.2, y);
    z -= 0.062 * foldWin * Math.exp(-Math.pow((ax - xf) / 0.062, 2));
  }

  // 7. Enigmatic upturned smile, sculpted lips & aristocratic pointed chin
  if (ax < 0.72 && y < -0.28 && y > -1.06) {
    const ym = gfMouthY(ax);
    const lipWin = 1 - gfSmoothstep(0.46, 0.62, ax);
    const lowerWin = 1 - gfSmoothstep(0.36, 0.54, ax);
    // Upper lip bow with slight Cupid's bow center
    const cupid = 0.018 * Math.exp(-Math.pow(ax / 0.08, 2));
    z += (0.085 - cupid) * lipWin * Math.exp(-Math.pow((y - (ym + 0.075)) / 0.065, 2));
    // Crisp recessed dark smile slit
    z -= 0.072 * lipWin * Math.exp(-Math.pow((y - ym) / 0.034, 2));
    // Lower lip cushion
    z += 0.095 * lowerWin * Math.exp(-Math.pow((y - (ym - 0.095)) / 0.072, 2));
  }

  // Labiomental crease under lower lip + prominent aristocratic pointed chin
  z -= 0.058 * Math.exp(-Math.pow(ax / 0.28, 2) - Math.pow((y + 0.96) / 0.09, 2));
  z += 0.175 * Math.exp(-Math.pow(ax / 0.30, 2) - Math.pow((y + 1.32) / 0.26, 2));

  // Subtle sculpted hollow below cheeks for sleek jawline taper
  z -= 0.058 * Math.exp(-Math.pow((ax - 0.74) / 0.26, 2) - Math.pow((y + 0.82) / 0.28, 2));

  return z;
}

/**
 * Build a solid thickened 3D Guy Fawkes mask faceplate shell with actual carved-out
 * almond eye openings, smooth front/back surfaces, and a stitched solid outer perimeter wall.
 */
function buildMaskShellGeometry({ cols = 76, rows = 92, thickness = 0.15 } = {}) {
  const stride = cols + 1;
  const frontCount = (rows + 1) * stride;
  const positions = new Float32Array(frontCount * 2 * 3);

  const yMin = -1.78;
  const yMax = 1.66;
  const yMid = (yMin + yMax) * 0.5;
  const yHalf = (yMax - yMin) * 0.5;

  const xyGrid = new Float32Array(frontCount * 2);

  for (let j = 0; j <= rows; j += 1) {
    // Cosine distribution clusters smooth rows around the crown & pointed chin
    const ny = -Math.cos((j / rows) * Math.PI);
    const y = yMid + ny * yHalf;
    const hw = gfMaskHalfWidth(ny);

    for (let i = 0; i <= cols; i += 1) {
      const u = (i / cols) * 2 - 1;
      // Mild non-linear horizontal spacing keeps silhouette edges crisp
      const s = Math.sign(u) * (0.78 * Math.abs(u) + 0.22 * u * u);
      const x = s * hw;
      const zFront = gfMaskSurfaceZ(x, y);
      // Taper thickness gently toward the outer edge for a sculpted beveled chrome rim
      const edgeFactor = Math.max(0.45, 1 - 0.42 * s * s);
      const zBack = zFront - thickness * edgeFactor;

      const idx = j * stride + i;
      xyGrid[idx * 2] = x;
      xyGrid[idx * 2 + 1] = y;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = zFront;

      const bIdx = frontCount + idx;
      positions[bIdx * 3] = x * 0.992;
      positions[bIdx * 3 + 1] = y * 0.996;
      positions[bIdx * 3 + 2] = zBack;
    }
  }

  const indices = [];
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;

      const cx = (xyGrid[a * 2] + xyGrid[b * 2] + xyGrid[c * 2] + xyGrid[d * 2]) * 0.25;
      const cy = (xyGrid[a * 2 + 1] + xyGrid[b * 2 + 1] + xyGrid[c * 2 + 1] + xyGrid[d * 2 + 1]) * 0.25;

      // Carve clean almond eye cutouts right out of the mask faceplate
      if (gfEyeCutoutMetric(cx, cy) < 0.96) continue;

      // Front shell (+Z facing outward)
      indices.push(a, b, d, a, d, c);
      // Back shell (-Z facing inward/rear)
      const ba = frontCount + a;
      const bb = frontCount + b;
      const bc = frontCount + c;
      const bd = frontCount + d;
      indices.push(ba, bd, bb, ba, bc, bd);
    }
  }

  // Stitch left & right perimeter edges so the mask has real physical thickness from every angle
  for (let j = 0; j < rows; j += 1) {
    // Left rim (i = 0)
    const fl0 = j * stride;
    const fl1 = (j + 1) * stride;
    const bl0 = frontCount + fl0;
    const bl1 = frontCount + fl1;
    indices.push(fl0, fl1, bl1, fl0, bl1, bl0);

    // Right rim (i = cols)
    const fr0 = j * stride + cols;
    const fr1 = (j + 1) * stride + cols;
    const br0 = frontCount + fr0;
    const br1 = frontCount + fr1;
    indices.push(fr0, br1, fr1, fr0, br0, br1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build a variable-radius sculpted 3D tapered tube hugging a 3D curve on the mask surface.
 * Used for the sharp handlebar mustache, dramatic arched eyebrows, eye bezels, and smile seam.
 */
function buildTaperedSurfaceTube(points, radiusFn, { radialSegments = 10, flattenZ = 0.62, closed = false } = {}) {
  const n = points.length;
  const ringStride = radialSegments + 1;
  const positions = [];
  const indices = [];

  const tangent = new THREE.Vector3();
  const surfaceNormal = new THREE.Vector3(0, 0, 1);
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();

  for (let i = 0; i < n; i += 1) {
    const t = n > 1 ? i / (n - 1) : 0;
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    tangent.subVectors(next, prev);
    if (tangent.lengthSq() < 1e-8) tangent.set(1, 0, 0);
    tangent.normalize();

    // Approximate outward mask normal near p so ribbon cross-sections sit flat on the faceplate
    surfaceNormal.set(p.x * 0.42, (p.y - 0.04) * 0.22, 1.0).normalize();
    side.crossVectors(tangent, surfaceNormal);
    if (side.lengthSq() < 1e-6) side.set(0, 1, 0);
    side.normalize();
    up.crossVectors(side, tangent).normalize();

    const r = Math.max(0.002, radiusFn(t));
    for (let k = 0; k <= radialSegments; k += 1) {
      const ang = (k / radialSegments) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      positions.push(
        p.x + side.x * ca * r + up.x * sa * r * flattenZ,
        p.y + side.y * ca * r + up.y * sa * r * flattenZ,
        p.z + side.z * ca * r + up.z * sa * r * flattenZ
      );
    }
  }

  for (let i = 0; i < n - 1; i += 1) {
    for (let k = 0; k < radialSegments; k += 1) {
      const a = i * ringStride + k;
      const b = a + 1;
      const c = (i + 1) * ringStride + k;
      const d = c + 1;
      indices.push(a, c, d, a, d, b);
    }
  }

  if (closed && n > 2) {
    for (let k = 0; k < radialSegments; k += 1) {
      const a = (n - 1) * ringStride + k;
      const b = a + 1;
      const c = k;
      const d = k + 1;
      indices.push(a, c, d, a, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build a sculpted 3D facial hair patch (goatee / soul patch) conforming seamlessly
 * to the curved mask surface with a sharp raised center ridge and crisp beveled borders.
 */
function buildSurfacePatchMesh(yTop, yBot, halfWidthFn, { rows = 18, cols = 14, height = 0.068, zOffset = 0.015 } = {}) {
  const stride = cols + 1;
  const positions = [];
  const indices = [];

  for (let j = 0; j <= rows; j += 1) {
    const v = j / rows;
    const y = yTop + (yBot - yTop) * v;
    const hw = Math.max(0.002, halfWidthFn(v));
    for (let i = 0; i <= cols; i += 1) {
      const u = (i / cols) * 2 - 1; // -1..1
      const x = u * hw;
      // Smoothly extrapolate below chin tip so the goatee dagger tip extends past the chin cleanly
      const yEval = Math.max(-1.74, y);
      const baseZ = gfMaskSurfaceZ(x, yEval) + (y < -1.74 ? (y + 1.74) * 0.25 : 0);
      const crown = Math.cos(u * Math.PI * 0.5) * Math.sin(Math.min(1, Math.max(0, v)) * Math.PI);
      const dz = zOffset + height * (0.25 + 0.75 * Math.pow(Math.max(0, crown), 0.65));
      positions.push(x, y, baseZ + dz);
    }
  }

  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, d, a, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sample a smooth 3D glowing panel-seam line conforming tightly onto the mask surface.
 */
function buildSurfaceLine(xyPoints, { zOffset = 0.016, color = '#38f29c', opacity = 0.72 } = {}) {
  const pts = xyPoints.map(([x, y]) => new THREE.Vector3(x, y, gfMaskSurfaceZ(x, y) + zOffset));
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  return new THREE.Line(geo, mat);
}

/**
 * Build the EPIC, Detailed, Cyberpunk 3D Guy Fawkes Mask for Sterling Scruple —
 * Scruple's Zcash-grade fully shielded post-quantum ZK-STARK privacy sidechain!
 */
export function buildSterlingGuyFawkesMask({
  silverColor = '#bccad8',
  neonColor = '#38f29c',
  crimsonColor = '#ff2a6d',
  scale = 1.0,
  activating = true
} = {}) {
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  // Generous invisible collider for clean click selection anywhere on the mask or halo
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 5.2, 3.6),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  root.add(hitMesh);

  // Sub-group for the mask head (levitates & tilts subtly independent of outer halos)
  const maskHead = new THREE.Group();
  root.add(maskHead);

  // ---- 1. Sculpted Brushed Sterling-Silver / Titanium Contoured Faceplate ----
  // Tuned roughness & subtle emissive avoid bloom blowout while maximizing sculptural chiaroscuro!
  const faceplateGeo = buildMaskShellGeometry({ cols: 80, rows: 96, thickness: 0.16 });
  const faceplateBaseEmissive = new THREE.Color('#0e1928');
  const faceplatePulseEmissive = new THREE.Color('#10543e');
  const faceplateMat = new THREE.MeshPhysicalMaterial({
    color: silverColor,
    emissive: faceplateBaseEmissive.clone(),
    emissiveIntensity: 0.18,
    metalness: 0.44,
    roughness: 0.36,
    clearcoat: 0.28,
    clearcoatRoughness: 0.34
  });
  const faceplateMesh = new THREE.Mesh(faceplateGeo, faceplateMat);
  maskHead.add(faceplateMesh);

  // Subtle holographic activation wireframe veil hugging the faceplate during activation surges
  const activationVeilMat = new THREE.MeshBasicMaterial({
    color: neonColor,
    wireframe: true,
    transparent: true,
    opacity: activating ? 0.06 : 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const activationVeil = new THREE.Mesh(faceplateGeo, activationVeilMat);
  activationVeil.scale.setScalar(1.011);
  maskHead.add(activationVeil);

  // Glowing sterling-emerald perimeter trim halo outlining the mask contour
  const rimPts = [];
  const rimSamples = 64;
  for (let i = 0; i <= rimSamples; i += 1) {
    const ang = (i / rimSamples) * Math.PI * 2;
    const ny = Math.cos(ang);
    const sideSign = Math.sin(ang) >= 0 ? 1 : -1;
    const y = -0.06 + ny * 1.72;
    const x = sideSign * gfMaskHalfWidth(ny);
    rimPts.push(new THREE.Vector3(x * 1.006, y, gfMaskSurfaceZ(x, y) - 0.035));
  }
  const rimLineMat = new THREE.LineBasicMaterial({
    color: neonColor,
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  maskHead.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rimPts), rimLineMat));

  // Deep jet-black anodized stealth carbon for iconic Guy Fawkes brows, mustache, goatee & eye bezels
  const obsidianHairMat = new THREE.MeshStandardMaterial({
    color: '#06080f',
    emissive: '#000000',
    emissiveIntensity: 0.0,
    metalness: 0.22,
    roughness: 0.42
  });
  const cyberVeinMat = neonMat(neonColor, 1.25);

  // ---- 2. Sculpted Almond Eye Bezels + Recessed Dark Visor + Piercing Cyber-Optic Eyes ----
  // Pitch-black curved inner shadow visor behind the eyes so zero background leaks through cutouts
  const eyeBacking = new THREE.Mesh(
    new THREE.SphereGeometry(1.12, 24, 18, Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.22, Math.PI * 0.44),
    new THREE.MeshBasicMaterial({
      color: '#020408',
      side: THREE.DoubleSide
    })
  );
  eyeBacking.scale.set(0.86, 0.92, 0.56);
  eyeBacking.position.set(0, 0.22, -0.42);
  maskHead.add(eyeBacking);

  const eyeOptics = [];
  const eyeIrisMats = [];
  for (const sideSign of [-1, 1]) {
    // Crisp dark sculpted almond eyelid bezel covering cutout rim seamlessly
    const lidPts = [];
    const lidSteps = 36;
    const tilt = 0.135;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    for (let k = 0; k <= lidSteps; k += 1) {
      const ang = (k / lidSteps) * Math.PI * 2;
      const u = Math.cos(ang);
      const ex = u * 0.258;
      const ey =
        Math.sin(ang) >= 0
          ? 0.098 * Math.pow(Math.max(0, 1 - u * u), 0.75) * Math.sin(ang)
          : -0.062 * Math.pow(Math.max(0, 1 - u * u), 0.85) * Math.abs(Math.sin(ang));
      const dx = ex * cosT - ey * sinT;
      const dy = ex * sinT + ey * cosT;
      const x = sideSign * (0.455 + dx);
      const y = 0.345 + dy;
      lidPts.push(new THREE.Vector3(x, y, gfMaskSurfaceZ(x, y) + 0.022));
    }
    const lidGeo = buildTaperedSurfaceTube(
      lidPts,
      (t) => {
        const isUpper = t < 0.5;
        const cornerFade = Math.sin(t * Math.PI * 2);
        return (isUpper ? 0.044 : 0.026) + 0.015 * Math.abs(cornerFade);
      },
      { radialSegments: 8, flattenZ: 0.65, closed: true }
    );
    maskHead.add(new THREE.Mesh(lidGeo, obsidianHairMat));

    // Piercing Cyber-Optic Iris Assembly recessed deeply behind the almond eye cutout
    const eyeGroup = new THREE.Group();
    const eyeX = sideSign * 0.455;
    const eyeY = 0.345;
    const eyeZ = gfMaskSurfaceZ(eyeX, eyeY) - 0.125;
    eyeGroup.position.set(eyeX, eyeY, eyeZ);
    eyeGroup.rotation.y = sideSign * 0.24;
    maskHead.add(eyeGroup);

    // Rich neon-emerald iris ring with dark cyber-pupil core (no white bloom washout!)
    const irisMat = new THREE.MeshStandardMaterial({
      color: '#10b981',
      emissive: neonColor,
      emissiveIntensity: 1.55,
      metalness: 0.2,
      roughness: 0.2
    });
    eyeIrisMats.push(irisMat);

    const irisRing = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.02, 10, 24), irisMat);
    const pupilDark = new THREE.Mesh(
      new THREE.CircleGeometry(0.055, 16),
      new THREE.MeshBasicMaterial({ color: '#03080d' })
    );
    pupilDark.position.z = -0.004;
    const pupilSpark = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 10, 10),
      neonMat('#00f5d4', 1.7)
    );
    pupilSpark.scale.z = 0.5;
    pupilSpark.position.z = 0.008;

    // Crimson cybernetic HUD targeting reticle arc orbiting each iris
    const reticle = new THREE.Mesh(
      new THREE.TorusGeometry(0.112, 0.011, 6, 20, Math.PI * 1.1),
      new THREE.MeshBasicMaterial({
        color: crimsonColor,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending
      })
    );
    reticle.position.z = 0.016;
    eyeGroup.add(pupilDark, irisRing, pupilSpark, reticle);
    eyeOptics.push({ group: eyeGroup, reticle, baseX: eyeX, baseY: eyeY, sideSign });
  }

  // ---- 3. Iconic Bold Arched Guy Fawkes Eyebrows ----
  for (const sideSign of [-1, 1]) {
    const browPts = [];
    const browSteps = 28;
    for (let k = 0; k <= browSteps; k += 1) {
      const t = k / browSteps;
      const ax = 0.125 + t * 0.89;
      const x = sideSign * ax;
      const y = gfBrowY(ax) + 0.018;
      browPts.push(new THREE.Vector3(x, y, gfMaskSurfaceZ(x, y) + 0.046));
    }
    const browGeo = buildTaperedSurfaceTube(
      browPts,
      (t) => {
        // Sharp dramatic inner brow -> crisp bold arch -> razor-fine outer point
        const rise = gfSmoothstep(0.0, 0.15, t);
        const taper = Math.pow(1 - t, 0.68);
        return 0.012 + 0.078 * (0.38 + 0.62 * rise) * taper;
      },
      { radialSegments: 10, flattenZ: 0.52 }
    );
    maskHead.add(new THREE.Mesh(browGeo, obsidianHairMat));

    // Subtle glowing emerald tech-trace hovering cleanly above each brow arch
    const browTrimXY = [];
    for (let k = 3; k <= 23; k += 2) {
      const t = k / 28;
      const ax = 0.125 + t * 0.89;
      browTrimXY.push([sideSign * ax, gfBrowY(ax) + 0.095]);
    }
    maskHead.add(buildSurfaceLine(browTrimXY, { zOffset: 0.022, color: neonColor, opacity: 0.52 }));
  }

  // ---- 4. Iconic Upturned Handlebar Mustache (The Signature Guy Fawkes Silhouette!) ----
  for (const sideSign of [-1, 1]) {
    const rawCtrl = [
      [0.022, -0.35],
      [0.145, -0.382],
      [0.3, -0.432],
      [0.465, -0.48],
      [0.625, -0.47],
      [0.76, -0.39],
      [0.865, -0.265],
      [0.895, -0.155],
      [0.835, -0.095]
    ].map(([ax, y]) => {
      const x = sideSign * ax;
      return new THREE.Vector3(x, y, gfMaskSurfaceZ(x, y) + 0.062);
    });
    const curve = new THREE.CatmullRomCurve3(rawCtrl);
    const sampled = curve.getPoints(40);

    const stacheGeo = buildTaperedSurfaceTube(
      sampled,
      (t) => {
        // Sharp philtrum part -> rich dramatic wing -> razor-sharp upturned handlebar tip!
        const startTaper = gfSmoothstep(0.0, 0.11, t);
        const midSwell = Math.exp(-Math.pow((t - 0.35) / 0.31, 2));
        const tipTaper = Math.pow(Math.max(0, 1 - t), 0.84);
        return 0.009 + (0.052 + 0.06 * midSwell) * (0.36 + 0.64 * startTaper) * tipTaper;
      },
      { radialSegments: 12, flattenZ: 0.56 }
    );
    maskHead.add(new THREE.Mesh(stacheGeo, obsidianHairMat));

    // Fine glowing emerald cyber-filament along upper ridge of the handlebar mustache
    const veinPts = sampled.slice(4, 34).map((p) => new THREE.Vector3(p.x, p.y + 0.018, p.z + 0.036));
    const veinGeo = new THREE.BufferGeometry().setFromPoints(veinPts);
    maskHead.add(
      new THREE.Line(
        veinGeo,
        new THREE.LineBasicMaterial({
          color: neonColor,
          transparent: true,
          opacity: 0.44,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      )
    );
  }

  // ---- 5. Crisp Enigmatic Upturned Grin Seam ----
  {
    const grinPts = [];
    const grinSteps = 32;
    for (let k = 0; k <= grinSteps; k += 1) {
      const u = (k / grinSteps) * 2 - 1;
      const x = u * 0.55;
      const y = gfMouthY(Math.abs(x));
      grinPts.push(new THREE.Vector3(x, y, gfMaskSurfaceZ(x, y) + 0.02));
    }
    const grinGeo = buildTaperedSurfaceTube(
      grinPts,
      (t) => 0.012 + 0.024 * Math.sin(t * Math.PI),
      { radialSegments: 8, flattenZ: 0.5 }
    );
    maskHead.add(new THREE.Mesh(grinGeo, obsidianHairMat));

    // Subtle dark corner dimples emphasizing the iconic knowing smirk
    for (const sideSign of [-1, 1]) {
      const dx = sideSign * 0.56;
      const dy = gfMouthY(0.56) + 0.01;
      const dimple = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), obsidianHairMat);
      dimple.scale.set(1.2, 0.7, 0.5);
      dimple.position.set(dx, dy, gfMaskSurfaceZ(dx, dy) + 0.014);
      maskHead.add(dimple);
    }
  }

  // ---- 6. Iconic Soul Patch & Razor-Pointed Imperial Goatee ----
  const soulPatchGeo = buildSurfacePatchMesh(
    -0.81,
    -1.02,
    (v) => 0.13 * Math.sin(Math.pow(v, 0.7) * Math.PI) * (1 - 0.3 * v),
    { rows: 12, cols: 10, height: 0.056, zOffset: 0.02 }
  );
  maskHead.add(new THREE.Mesh(soulPatchGeo, obsidianHairMat));

  const goateeGeo = buildSurfacePatchMesh(
    -1.05,
    -1.95,
    (v) => {
      if (v < 0.25) return 0.095 + (v / 0.25) * 0.16;
      const tail = (v - 0.25) / 0.75;
      return 0.255 * Math.pow(Math.max(0, 1 - tail), 1.15);
    },
    { rows: 24, cols: 14, height: 0.082, zOffset: 0.022 }
  );
  maskHead.add(new THREE.Mesh(goateeGeo, obsidianHairMat));

  // Crisp glowing cyberpunk spine trace down the pointed goatee
  const goateeLinePts = [];
  for (let k = 0; k <= 12; k += 1) {
    const v = k / 12;
    const y = -1.11 - v * 0.75;
    const yEval = Math.max(-1.74, y);
    const z = gfMaskSurfaceZ(0, yEval) + (y < -1.74 ? (y + 1.74) * 0.25 : 0) + 0.106;
    goateeLinePts.push(new THREE.Vector3(0, y, z));
  }
  maskHead.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(goateeLinePts),
      new THREE.LineBasicMaterial({
        color: neonColor,
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    )
  );

  // ---- 7. Cyberpunk Reimagined "Rosy Cheeks" — Crisp Crimson Circuit Medallions ----
  const cheekMats = [];
  for (const sideSign of [-1, 1]) {
    const cx = sideSign * 0.65;
    const cy = -0.02;
    const hexPts = [];
    for (let k = 0; k <= 6; k += 1) {
      const ang = (k / 6) * Math.PI * 2 + Math.PI / 6;
      const px = cx + Math.cos(ang) * 0.18;
      const py = cy + Math.sin(ang) * 0.145;
      hexPts.push([px, py]);
    }
    const hexLine = buildSurfaceLine(hexPts, { zOffset: 0.022, color: crimsonColor, opacity: 0.72 });
    maskHead.add(hexLine);
    cheekMats.push(hexLine.material);

    // Inner nested hex ring for high-detail cyber-etching
    const innerHex = [];
    for (let k = 0; k <= 6; k += 1) {
      const ang = (k / 6) * Math.PI * 2 + Math.PI / 6;
      innerHex.push([cx + Math.cos(ang) * 0.095, cy + Math.sin(ang) * 0.075]);
    }
    maskHead.add(buildSurfaceLine(innerHex, { zOffset: 0.022, color: crimsonColor, opacity: 0.45 }));

    // Soft glowing rosy-cyber blush flush on each apple cheekbone (controlled opacity — no blowout)
    const blushMat = new THREE.MeshBasicMaterial({
      color: crimsonColor,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    cheekMats.push(blushMat);
    const blush = new THREE.Mesh(new THREE.CircleGeometry(0.155, 6), blushMat);
    blush.position.set(cx, cy, gfMaskSurfaceZ(cx, cy) + 0.018);
    blush.rotation.y = sideSign * 0.44;
    blush.rotation.x = 0.08;
    maskHead.add(blush);

    // Micro circuit trace extending from cheek medallion toward the temple armor seam
    maskHead.add(
      buildSurfaceLine(
        [
          [sideSign * 0.81, 0.02],
          [sideSign * 0.96, 0.08],
          [sideSign * 1.08, -0.06]
        ],
        { zOffset: 0.018, color: crimsonColor, opacity: 0.54 }
      )
    );
  }

  // ---- 8. Cyberpunk Tech-Seam Panel Lines & Forehead ZK-STARK Crest ----
  const panelSeamMats = [];
  for (const sideSign of [-1, 1]) {
    // Upper forehead to brow-bridge armor plate seam (dark etched groove + neon micro-glow)
    const foreheadSeam = [
      [sideSign * 0.48, 1.48],
      [sideSign * 0.37, 1.12],
      [sideSign * 0.22, 0.84],
      [sideSign * 0.14, 0.62]
    ];
    const fLine = buildSurfaceLine(foreheadSeam, { zOffset: 0.016, color: '#38bdf8', opacity: 0.62 });
    maskHead.add(fLine);
    panelSeamMats.push(fLine.material);

    // Cheekbone-to-jaw cyberpunk faceplate split seam
    const jawSeam = [
      [sideSign * 1.16, 0.24],
      [sideSign * 0.98, -0.14],
      [sideSign * 0.88, -0.58],
      [sideSign * 0.62, -1.16],
      [sideSign * 0.34, -1.5]
    ];
    const jLine = buildSurfaceLine(jawSeam, { zOffset: 0.016, color: neonColor, opacity: 0.62 });
    maskHead.add(jLine);
    panelSeamMats.push(jLine.material);

    // Temple armor chevron traces
    const tLine = buildSurfaceLine(
      [
        [sideSign * 0.72, 1.24],
        [sideSign * 0.86, 0.96],
        [sideSign * 1.04, 0.76]
      ],
      { zOffset: 0.016, color: neonColor, opacity: 0.5 }
    );
    maskHead.add(tLine);
    panelSeamMats.push(tLine.material);
  }
  // Center nose-bridge micro holographic telemetry trace
  const nLine = buildSurfaceLine(
    [
      [0, 0.86],
      [0, 0.54],
      [0, 0.22]
    ],
    { zOffset: 0.02, color: '#7dd3fc', opacity: 0.48 }
  );
  maskHead.add(nLine);
  panelSeamMats.push(nLine.material);

  // Sleek Recessed Forehead ZK-STARK Diamond Crest at (0, 1.10) — dark backing makes it razor-crisp!
  const crestGroup = new THREE.Group();
  const crestY = 1.1;
  crestGroup.position.set(0, crestY, gfMaskSurfaceZ(0, crestY) + 0.032);
  crestGroup.rotation.x = -0.22;
  maskHead.add(crestGroup);

  const crestBackplate = new THREE.Mesh(
    new THREE.CircleGeometry(0.165, 4),
    obsidianHairMat
  );
  crestBackplate.position.z = -0.005;
  const crestOuter = new THREE.Mesh(
    new THREE.RingGeometry(0.125, 0.16, 4),
    new THREE.MeshBasicMaterial({
      color: neonColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending
    })
  );
  const crestGemMat = neonMat(neonColor, 1.45);
  const crestGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 0), crestGemMat);
  crestGroup.add(crestBackplate, crestOuter, crestGem);

  // ---- 9. Swept-Back Armored Cyber-Temple Transceiver Wings ----
  const armorHull = darkHullMat('#101726', '#05151b', 0.32);
  for (const sideSign of [-1, 1]) {
    const wingGroup = new THREE.Group();
    wingGroup.position.set(sideSign * 1.24, 0.36, 0.05);
    wingGroup.rotation.y = sideSign * -0.35;
    maskHead.add(wingGroup);

    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.52), armorHull);
    addNeonEdges(pod, '#94a3b8', 0.72);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.98, 0.34), armorHull);
    blade.position.set(sideSign * 0.11, 0.25, -0.26);
    blade.rotation.x = -0.38;
    addNeonEdges(blade, neonColor, 0.85);
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.06), cyberVeinMat);
    slit.position.set(sideSign * 0.1, 0.02, 0.16);
    wingGroup.add(pod, blade, slit);
  }

  // ---- 10. Sculpted Armored Cyberpunk Back-Skull Dome & Shielded Pool Core ----
  const backChassis = new THREE.Group();
  backChassis.position.set(0, 0.04, -0.28);
  maskHead.add(backChassis);

  // Contoured dark obsidian occipital dome (sleek skull curvature instead of blocky cylinder)
  const craniumDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.92, 20, 16, Math.PI * 1.04, Math.PI * 0.92, Math.PI * 0.12, Math.PI * 0.76),
    darkHullMat('#0b1020', '#041216', 0.25)
  );
  craniumDome.scale.set(0.94, 1.32, 0.92);
  craniumDome.position.z = -0.14;
  backChassis.add(craniumDome);

  const craniumWire = new THREE.Mesh(
    new THREE.SphereGeometry(0.935, 14, 10, Math.PI * 1.04, Math.PI * 0.92, Math.PI * 0.12, Math.PI * 0.76),
    new THREE.MeshBasicMaterial({
      color: neonColor,
      wireframe: true,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending
    })
  );
  craniumWire.scale.set(0.94, 1.32, 0.92);
  craniumWire.position.z = -0.14;
  backChassis.add(craniumWire);

  // Armored dark-titanium occipital spine ribs + neon micro-edges
  for (let i = 0; i < 5; i += 1) {
    const ribY = 0.82 - i * 0.42;
    const ribW = 0.72 - Math.abs(i - 2) * 0.12;
    const rib = new THREE.Mesh(
      new THREE.BoxGeometry(ribW, 0.11, 0.28),
      darkHullMat('#111827', '#051c1d', 0.3)
    );
    rib.position.set(0, ribY, -0.82 + Math.abs(i - 2) * 0.07);
    addNeonEdges(rib, i === 2 ? crimsonColor : neonColor, 0.75);
    backChassis.add(rib);
  }

  // Twin armored fiber-optic neural conduits sweeping from temple wings into rear ZK core
  for (const sideSign of [-1, 1]) {
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sideSign * 1.15, 0.32, 0.12),
      new THREE.Vector3(sideSign * 0.95, 0.15, -0.58),
      new THREE.Vector3(sideSign * 0.44, 0.02, -0.96)
    ]);
    const cable = new THREE.Mesh(
      new THREE.TubeGeometry(cableCurve, 16, 0.032, 6, false),
      neonMat(neonColor, 0.85)
    );
    backChassis.add(cable);
  }

  // Spinning Zero-Knowledge Shielded Pool Core nested cleanly in the rear occipital housing
  const zkCoreGroup = new THREE.Group();
  zkCoreGroup.position.set(0, 0.02, -1.04);
  backChassis.add(zkCoreGroup);

  const zkInnerCrystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    neonMat(neonColor, 1.35)
  );
  const zkOuterCage = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.4, 0),
    new THREE.MeshBasicMaterial({
      color: silverColor,
      wireframe: true,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending
    })
  );
  zkCoreGroup.add(zkInnerCrystal, zkOuterCage);

  // ---- 11. Twin Counter-Rotating Cyberpunk ZK-STARK Halos & Shielded Note Prisms ----
  const outerHaloGroup = new THREE.Group();
  outerHaloGroup.position.set(0, 0.05, -0.68);
  root.add(outerHaloGroup);

  // 4 Armored Segmented STARK Halo Arcs framing the Guy Fawkes silhouette
  const arcSpan = Math.PI * 0.38;
  for (let s = 0; s < 4; s += 1) {
    const startAng = s * (Math.PI * 0.5) + 0.18;
    const segArc = new THREE.Mesh(
      new THREE.TorusGeometry(2.68, 0.056, 8, 28, arcSpan),
      darkHullMat('#121a2d', '#06201c', 0.38)
    );
    segArc.rotation.z = startAng;
    addNeonEdges(segArc, s % 2 === 0 ? neonColor : silverColor, 0.88);
    outerHaloGroup.add(segArc);

    const pipAng = startAng + arcSpan * 0.5;
    const pip = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.095, 0),
      neonMat(s % 2 === 0 ? neonColor : crimsonColor, 1.35)
    );
    pip.position.set(Math.cos(pipAng) * 2.68, Math.sin(pipAng) * 2.68, 0.04);
    outerHaloGroup.add(pip);
  }

  const dialRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.38, 0.016, 6, 80),
    new THREE.MeshBasicMaterial({
      color: silverColor,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending
    })
  );
  outerHaloGroup.add(dialRing);

  // 12-Segment Consensus Voting / Activation Signaling Ring orbiting outside the STARK halo
  const voteRingGroup = new THREE.Group();
  voteRingGroup.position.set(0, 0.05, -0.68);
  voteRingGroup.visible = activating;
  root.add(voteRingGroup);

  const voteSegments = [];
  const voteSegCount = 12;
  const voteArcLen = (Math.PI * 2) / voteSegCount - 0.13;
  const voteSegGeo = new THREE.TorusGeometry(3.04, 0.036, 8, 12, voteArcLen);
  const cVoteIdle = new THREE.Color('#134e4a');
  const cVoteEmerald = new THREE.Color(neonColor);
  const cVoteGold = new THREE.Color('#ffd43b');

  for (let i = 0; i < voteSegCount; i += 1) {
    const segMat = new THREE.MeshStandardMaterial({
      color: '#dcfce7',
      emissive: neonColor,
      emissiveIntensity: 0.6,
      metalness: 0.25,
      roughness: 0.2,
      transparent: true,
      opacity: 0.65
    });
    const seg = new THREE.Mesh(voteSegGeo, segMat);
    seg.rotation.z = (i / voteSegCount) * Math.PI * 2 + 0.065;
    voteRingGroup.add(seg);
    voteSegments.push({ mesh: seg, mat: segMat, idx: i });
  }

  // Inner Tilted Nullifier-IMT Ring with 6 Orbiting Shielded Note Prisms
  const innerHaloGroup = new THREE.Group();
  innerHaloGroup.position.set(0, 0.02, -0.45);
  innerHaloGroup.rotation.set(0.32, -0.22, 0.18);
  root.add(innerHaloGroup);

  const imtRingMat = new THREE.MeshBasicMaterial({
    color: neonColor,
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending
  });
  const imtRing = new THREE.Mesh(new THREE.TorusGeometry(2.14, 0.022, 8, 72), imtRingMat);
  const imtSubRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.96, 0.012, 6, 64),
    new THREE.MeshBasicMaterial({
      color: crimsonColor,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending
    })
  );
  innerHaloGroup.add(imtRing, imtSubRing);

  const notePrisms = [];
  const prismGeo = new THREE.OctahedronGeometry(0.11, 0);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const pMat = neonMat(i % 3 === 0 ? silverColor : neonColor, 1.25);
    const prism = new THREE.Mesh(prismGeo, pMat);
    prism.scale.set(0.72, 1.35, 0.72);
    prism.position.set(Math.cos(a) * 2.14, Math.sin(a) * 2.14, 0);
    innerHaloGroup.add(prism);
    notePrisms.push(prism);
  }

  // ---- 12. Encrypted Digital Privacy Shroud (Sleek 3D Vertical Cipher Shards + Stealth Scan Ring) ----
  const shroudCount = 72;
  const shroudSeeds = [];
  const shardGeo = new THREE.OctahedronGeometry(0.055, 0);
  shardGeo.scale(0.55, 2.2, 0.55);
  const shardMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const shroudMesh = new THREE.InstancedMesh(shardGeo, shardMat, shroudCount);
  shroudMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const cEm = new THREE.Color(neonColor);
  const cSil = new THREE.Color(silverColor);
  const cCrim = new THREE.Color(crimsonColor);
  const shardDummy = new THREE.Object3D();

  for (let i = 0; i < shroudCount; i += 1) {
    const angle = (i / shroudCount) * Math.PI * 2 + (i % 7) * 0.13;
    // Keep encrypted cipher shards cleanly framing the perimeter behind the faceplate plane
    const radius = 2.4 + ((i * 37) % 100) / 72;
    const y = -2.4 + ((i * 53) % 100) / 21;
    const zDepth = -Math.abs(Math.sin(angle)) * radius * 0.42 - 0.55;
    shroudSeeds.push({ angle, radius, y, zDepth, speed: 0.36 + ((i * 19) % 10) * 0.06 });

    shardDummy.position.set(Math.cos(angle) * radius, y, zDepth);
    shardDummy.updateMatrix();
    shroudMesh.setMatrixAt(i, shardDummy.matrix);

    const col = i % 10 === 0 ? cCrim : i % 3 === 0 ? cSil : cEm;
    shroudMesh.setColorAt(i, col);
  }
  if (shroudMesh.instanceColor) shroudMesh.instanceColor.needsUpdate = true;
  root.add(shroudMesh);

  // Subtle holographic privacy scan ring sweeping gently over the mask silhouette
  const scanRingMat = new THREE.MeshBasicMaterial({
    color: neonColor,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const scanRing = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.012, 6, 48), scanRingMat);
  scanRing.rotation.x = Math.PI / 2;
  maskHead.add(scanRing);

  return {
    root,
    hitMesh,
    maskHead,
    faceplateMat,
    rimLineMat,
    eyeOptics,
    eyeIrisMats,
    crestGem,
    crestGemMat,
    cheekMats,
    zkCoreGroup,
    outerHaloGroup,
    innerHaloGroup,
    notePrisms,
    shroudMesh,
    shroudSeeds,
    scanRing,
    scanRingMat,
    update(elapsed, dt, pulse = 0) {
      // Rhythmic activation heartbeat while SIP-0303 voting is underway (~2.6s period)
      const breath = activating ? 0.5 - 0.5 * Math.cos(elapsed * 2.4) : 0.2;
      const surge = activating ? Math.pow(breath, 2.0) : 0;

      // Dignified levitation, breathing activation scale & watchful cyber head sway
      maskHead.position.y = Math.sin(elapsed * 1.15) * 0.14;
      maskHead.rotation.y = Math.sin(elapsed * 0.48) * 0.1;
      maskHead.rotation.x = Math.cos(elapsed * 0.65) * 0.032;
      const breathScale = 1.0 + (activating ? breath * 0.03 : 0) + pulse * 0.045;
      maskHead.scale.setScalar(breathScale);

      // Glowing cyber-optics power-up heartbeat & intense flare on ZK STARK proof bursts
      const eyeScanX = Math.sin(elapsed * 0.95) * 0.02;
      for (const eo of eyeOptics) {
        eo.group.position.x = eo.baseX + eyeScanX;
        eo.reticle.rotation.z += dt * (1.2 + surge * 2.6 + pulse * 5.0) * eo.sideSign;
      }
      const irisBoost = (activating ? 0.95 + surge * 1.35 : 1.5 + 0.3 * Math.sin(elapsed * 3.2)) + pulse * 2.2;
      for (const im of eyeIrisMats) im.emissiveIntensity = irisBoost;

      crestGem.rotation.y += dt * (1.3 + surge * 2.2 + pulse * 4.5);
      crestGemMat.emissiveIntensity = 1.05 + surge * 1.15 + pulse * 1.8;
      crestOuter.scale.setScalar(1.0 + surge * 0.16 + pulse * 0.24);

      // Faceplate breathing emerald activation surge + holographic materialization veil
      faceplateMat.emissive
        .copy(faceplateBaseEmissive)
        .lerp(faceplatePulseEmissive, Math.min(1, surge * 0.68 + pulse * 0.7));
      faceplateMat.emissiveIntensity = 0.14 + surge * 0.3 + pulse * 0.32;
      activationVeilMat.opacity = activating ? 0.015 + surge * 0.09 + pulse * 0.14 : pulse * 0.14;

      rimLineMat.opacity = (activating ? 0.36 + surge * 0.56 : 0.54 + 0.16 * Math.sin(elapsed * 2.4)) + pulse * 0.3;
      for (const sm of panelSeamMats) {
        sm.opacity = (activating ? 0.3 + surge * 0.55 : 0.56) + pulse * 0.25;
      }
      cheekMats.forEach((cm, idx) => {
        // Alternate hex line vs soft blush disc
        cm.opacity = idx % 2 === 0 ? 0.48 + surge * 0.42 + pulse * 0.2 : 0.09 + surge * 0.11 + pulse * 0.08;
      });

      // Back neural shielded pool core
      zkCoreGroup.rotation.y -= dt * (0.9 + surge * 1.6 + pulse * 3.2);
      zkCoreGroup.rotation.x += dt * 0.45;

      // Counter-rotating cryptographic halos breathing slightly on activation surges
      const haloBreath = 1.0 + (activating ? breath * 0.024 : 0) + pulse * 0.04;
      outerHaloGroup.scale.setScalar(haloBreath);
      outerHaloGroup.rotation.z -= dt * (0.18 + surge * 0.35 + pulse * 1.4);
      innerHaloGroup.rotation.z += dt * (0.34 + surge * 0.55 + pulse * 2.2);
      innerHaloGroup.rotation.y = -0.22 + Math.sin(elapsed * 0.55) * 0.14;
      imtRingMat.opacity = 0.38 + surge * 0.46 + pulse * 0.25;

      // 12-Segment Consensus Voting / Activation Ring sweeping wave
      if (activating && voteRingGroup.visible) {
        voteRingGroup.rotation.z += dt * 0.14;
        voteRingGroup.scale.setScalar(1.0 + breath * 0.032 + pulse * 0.05);
        const sweepIdx = (elapsed * 3.4) % voteSegCount;
        for (const seg of voteSegments) {
          // Shortest angular distance around the 12-segment voting circle
          let d = Math.abs(seg.idx - sweepIdx);
          if (d > voteSegCount * 0.5) d = voteSegCount - d;
          const wave = Math.exp(-Math.pow(d / 2.1, 2));
          const lit = Math.min(1, wave * 0.85 + surge * 0.55 + pulse * 0.9);
          seg.mat.emissive
            .copy(cVoteIdle)
            .lerp(cVoteEmerald, lit)
            .lerp(cVoteGold, Math.pow(wave, 2.4) * 0.65);
          seg.mat.emissiveIntensity = 0.25 + lit * 1.45;
          seg.mat.opacity = 0.24 + lit * 0.72;
        }
      }

      for (let i = 0; i < notePrisms.length; i += 1) {
        notePrisms[i].rotation.y += dt * 1.8;
        notePrisms[i].rotation.x += dt * 1.1;
      }

      // Drifting 3D encrypted cipher shards framing the mask perimeter
      for (let i = 0; i < shroudSeeds.length; i += 1) {
        const s = shroudSeeds[i];
        let y = s.y + ((elapsed * s.speed) % 4.8);
        if (y > 2.4) y -= 4.8;
        const a = s.angle + elapsed * 0.1;
        shardDummy.position.set(
          Math.cos(a) * s.radius,
          y,
          -Math.abs(Math.sin(a)) * s.radius * 0.42 - 0.55
        );
        shardDummy.rotation.y = elapsed * 1.2 + i;
        shardDummy.updateMatrix();
        shroudMesh.setMatrixAt(i, shardDummy.matrix);
      }
      shroudMesh.instanceMatrix.needsUpdate = true;

      // Periodic holographic privacy scan sweep down the faceplate
      const scanPhase = (elapsed * (activating ? 0.42 : 0.3)) % 1;
      const scanY = 1.7 - scanPhase * 3.5;
      const ny = Math.max(-0.98, Math.min(0.98, (scanY + 0.06) / 1.72));
      const scanR = Math.max(0.32, gfMaskHalfWidth(ny) * 1.06);
      scanRing.position.y = scanY;
      scanRing.scale.set(scanR / 1.42, 0.72, scanR / 1.42);
      const edgeFade = Math.sin(scanPhase * Math.PI);
      scanRingMat.opacity = (0.14 + surge * 0.26 + pulse * 0.42) * edgeFade;
    }
  };
}

/**
 * Build the SIP-0303 Trustless ZK-STARK Vault Bridge physically linking Scruple L1
 * to the Sterling Scruple privacy sidechain — twin helical encrypted strands + a central
 * hexagonal STARK Proof Verifier Gate where public L1 UTXOs morph into shielded notes!
 */
export function buildZkVaultBridge({
  from,
  to,
  l1Color = '#00ddff',
  shieldColor = '#38f29c',
  silverColor = '#dce6f2',
  sag = -1.25,
  showGate = true,
  activating = true
}) {
  const group = new THREE.Group();
  let highlightState = 'normal'; // 'normal' | 'highlighted' | 'dimmed'

  const strandAMat = new THREE.LineBasicMaterial({
    color: l1Color,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const strandBMat = new THREE.LineBasicMaterial({
    color: shieldColor,
    transparent: true,
    opacity: 0.74,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const coreLineMat = new THREE.LineBasicMaterial({
    color: silverColor,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  const strandA = new THREE.Line(new THREE.BufferGeometry(), strandAMat);
  const strandB = new THREE.Line(new THREE.BufferGeometry(), strandBMat);
  const coreLine = new THREE.Line(new THREE.BufferGeometry(), coreLineMat);
  group.add(strandA, strandB, coreLine);

  // Central SIP-0303 VaultV3 STARK Verifier Gate (zero guardians — pure math!)
  let gateGroup = null;
  let gateHitMesh = null;
  let innerRing = null;
  let gateCore = null;

  if (showGate) {
    gateGroup = new THREE.Group();
    group.add(gateGroup);

    gateHitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 2.2, 1.4),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    gateGroup.add(gateHitMesh);

    const outerHex = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.085, 8, 6),
      darkHullMat('#121a2d', '#06332a', 0.5)
    );
    addNeonEdges(outerHex, shieldColor, 0.95);
    gateGroup.add(outerHex);

    innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.042, 8, 24),
      neonMat(silverColor, 1.15)
    );
    gateGroup.add(innerRing);

    gateCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      neonMat(shieldColor, 1.55)
    );
    gateGroup.add(gateCore);
  }

  // Animated peg-in (L1 -> Sterling) and epoch proof (Sterling -> L1) packets
  const pegInPackets = [];
  const proofPackets = [];
  const pktGeo = new THREE.OctahedronGeometry(0.135, 0);
  const cL1 = new THREE.Color(l1Color);
  const cSh = new THREE.Color(shieldColor);

  for (let i = 0; i < 4; i += 1) {
    const pMat = new THREE.MeshStandardMaterial({
      color: '#eef6ff',
      emissive: l1Color,
      emissiveIntensity: 1.45,
      metalness: 0.3,
      roughness: 0.2
    });
    const pm = new THREE.Mesh(pktGeo, pMat);
    group.add(pm);
    pegInPackets.push({ mesh: pm, mat: pMat, phase: i / 4 });

    const rMat = neonMat(shieldColor, 1.45);
    const rm = new THREE.Mesh(pktGeo, rMat);
    group.add(rm);
    proofPackets.push({ mesh: rm, phase: (i + 0.5) / 4 });
  }

  const curve = new THREE.QuadraticBezierCurve3(from.clone(), new THREE.Vector3(), to.clone());
  const tangent = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const sideA = new THREE.Vector3();
  const sideB = new THREE.Vector3();
  const basePt = new THREE.Vector3();

  function rebuildCurve(newFrom, newTo) {
    const mid = newFrom.clone().lerp(newTo, 0.5);
    mid.y += sag;
    curve.v0.copy(newFrom);
    curve.v1.copy(mid);
    curve.v2.copy(newTo);

    const steps = 64;
    const ptsCore = [];
    const ptsA = [];
    const ptsB = [];

    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      curve.getPoint(u, basePt);
      curve.getTangent(u, tangent).normalize();
      sideA.crossVectors(tangent, upVec);
      if (sideA.lengthSq() < 1e-4) sideA.set(0, 0, 1);
      sideA.normalize();
      sideB.crossVectors(sideA, tangent).normalize();

      // Pinch helix neatly at endpoints and smoothly flare through the middle
      const env = Math.sin(u * Math.PI);
      const helixR = 0.36 * (0.35 + 0.65 * env);
      const theta = u * Math.PI * 10;
      const ca = Math.cos(theta) * helixR;
      const sa = Math.sin(theta) * helixR;

      ptsCore.push(basePt.clone());
      ptsA.push(
        new THREE.Vector3(
          basePt.x + sideA.x * ca + sideB.x * sa,
          basePt.y + sideA.y * ca + sideB.y * sa,
          basePt.z + sideA.z * ca + sideB.z * sa
        )
      );
      ptsB.push(
        new THREE.Vector3(
          basePt.x - sideA.x * ca - sideB.x * sa,
          basePt.y - sideA.y * ca - sideB.y * sa,
          basePt.z - sideA.z * ca - sideB.z * sa
        )
      );
    }

    coreLine.geometry.setFromPoints(ptsCore);
    strandA.geometry.setFromPoints(ptsA);
    strandB.geometry.setFromPoints(ptsB);

    if (gateGroup) {
      curve.getPoint(0.5, gateGroup.position);
      curve.getTangent(0.5, tangent).normalize();
      gateGroup.lookAt(gateGroup.position.clone().add(tangent));
    }
  }

  rebuildCurve(from, to);

  return {
    group,
    curve,
    gateGroup,
    gateHitMesh,
    setEndpoints: rebuildCurve,
    update(time, speedBoost = 1) {
      for (const p of pegInPackets) {
        const u = (p.phase + time * 0.21 * speedBoost) % 1;
        curve.getPoint(u, p.mesh.position);
        p.mesh.position.y += 0.32;
        p.mesh.rotation.y = time * 2.6;
        p.mesh.rotation.x = time * 1.4;
        // Morph color from transparent-L1 cyan -> shielded ZK emerald as it passes the STARK Gate!
        const shieldMix = gfSmoothstep(0.42, 0.58, u);
        p.mat.emissive.copy(cL1).lerp(cSh, shieldMix);
      }
      for (const p of proofPackets) {
        const u = 1 - ((p.phase + time * 0.18 * speedBoost) % 1);
        curve.getPoint(u, p.mesh.position);
        p.mesh.position.y -= 0.32;
        p.mesh.rotation.y = -time * 2.4;
      }
      if (innerRing && gateCore) {
        const beat = activating ? 0.5 - 0.5 * Math.cos(time * 2.4) : 0.4;
        const surge = activating ? Math.pow(beat, 2.0) : 0;
        innerRing.rotation.z = time * (0.9 + surge * 1.2 + (speedBoost - 1) * 1.4);
        gateCore.rotation.y = -time * 1.8;
        gateCore.rotation.x = time * 1.1;
        gateCore.material.emissiveIntensity = 1.05 + surge * 1.2 + (speedBoost - 1) * 0.8;
        gateGroup.scale.setScalar(1.0 + (activating ? beat * 0.08 : 0));
        if (activating && highlightState === 'normal') {
          strandAMat.opacity = 0.4 + surge * 0.5;
          strandBMat.opacity = 0.42 + surge * 0.54;
          coreLineMat.opacity = 0.16 + surge * 0.34;
        }
      }
    },
    setHighlighted(isHighlighted, isDimmed) {
      highlightState = isHighlighted ? 'highlighted' : isDimmed ? 'dimmed' : 'normal';
      strandAMat.opacity = isHighlighted ? 1.0 : isDimmed ? 0.18 : 0.68;
      strandBMat.opacity = isHighlighted ? 1.0 : isDimmed ? 0.2 : 0.74;
      coreLineMat.opacity = isHighlighted ? 0.65 : isDimmed ? 0.1 : 0.32;
    }
  };
}
