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
  } else if (app.id === 'app-scruplex') {
    // Exchange Twin-Pillar Swap Gate (XSL <-> BTC)
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.1, 0.28), hull);
    p1.position.x = -0.4;
    addNeonEdges(p1, color, 0.85);
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.1, 0.28), hull);
    p2.position.x = 0.4;
    addNeonEdges(p2, color, 0.85);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.04, 8, 24), neon);
    root.add(p1, p2, ring);
    spinner = ring;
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
