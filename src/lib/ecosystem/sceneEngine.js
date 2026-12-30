import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  computeGrowthState,
  ECOSYSTEM_APPS,
  ECOSYSTEM_HARDWARE,
  ECOSYSTEM_SIDECHAINS,
  ECOSYSTEM_WALLETS,
  FALLBACK_MINT,
  FALLBACK_POOLS,
  LIVE_TIMELINE_PROGRESS,
  PROJECTED_FUTURE_MINTS
} from './catalog.js';
import {
  buildCyberApp,
  buildCyberHardware,
  buildCyberVaultBank,
  buildCyberWallet,
  buildGuardianSentinel,
  buildMiningPoolRig,
  buildMultisigChainBridge,
  buildSoloCpuRig,
  buildSterlingGuyFawkesMask,
  buildZkVaultBridge
} from './cyberModels.js';

const MINT_CENTER = new THREE.Vector3(16.8, 2.0, 0.8);
const STERLING_CENTER = new THREE.Vector3(-17.8, 3.0, -0.4);
const MAX_NODE_BEACONS = 340;
const MAX_GOSSIP_EDGES = 620;

const CAMERA_PRESETS = {
  overview: {
    position: new THREE.Vector3(-2.6, 15.8, 45.8),
    target: new THREE.Vector3(-2.8, 0.3, 0.4)
  },
  blockchain: {
    position: new THREE.Vector3(-4.5, 5.2, 13.8),
    target: new THREE.Vector3(0, 0, 0)
  },
  ecash: {
    position: new THREE.Vector3(19.0, 5.6, 13.4),
    target: MINT_CENTER.clone()
  },
  sidechains: {
    position: new THREE.Vector3(-13.6, 3.6, 11.2),
    target: new THREE.Vector3(STERLING_CENTER.x, STERLING_CENTER.y + 0.35, STERLING_CENTER.z)
  },
  wallets: {
    position: new THREE.Vector3(2.0, 10.6, 25.5),
    target: new THREE.Vector3(1.5, 0.8, 3.0)
  },
  mining: {
    position: new THREE.Vector3(-1.8, 10.2, 24.5),
    target: new THREE.Vector3(-0.5, -3.8, 0.5)
  },
  apps: {
    position: new THREE.Vector3(2.5, 22.0, 35.0),
    target: new THREE.Vector3(1.5, 0.0, 0.0)
  },
  gaming: {
    position: new THREE.Vector3(19.5, 13.5, -15.5),
    target: new THREE.Vector3(11.8, 5.6, -8.2)
  },
  hardware: {
    position: new THREE.Vector3(3.5, 11.5, 16.0),
    target: new THREE.Vector3(0.6, 5.8, 7.8)
  }
};

function createGlowTexture(innerHex, midHex) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, innerHex);
  g.addColorStop(0.32, midHex);
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createFresnelMaterial(coreHex, rimHex, opacity = 0.88, power = 2.4) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(coreHex) },
      uRimColor: { value: new THREE.Color(rimHex) },
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uOpacity: { value: opacity },
      uPower: { value: power }
    },
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uCoreColor;
      uniform vec3 uRimColor;
      uniform float uTime;
      uniform float uPulse;
      uniform float uOpacity;
      uniform float uPower;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        float ndotv = clamp(dot(normalize(vNormalW), normalize(vViewDir)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, uPower);
        float latBand = 0.5 + 0.5 * sin(vLocalPos.y * 9.0 - uTime * 1.4);
        float shimmer = 0.06 * latBand * (0.4 + fresnel);
        vec3 col = mix(uCoreColor, uRimColor, clamp(fresnel * 1.25 + uPulse * 0.4, 0.0, 1.0));
        col += uRimColor * (shimmer + uPulse * 0.45);
        float alpha = clamp(uOpacity * (0.28 + fresnel * 0.85 + uPulse * 0.16), 0.14, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide
  });
}

function latLonToUnitVector(lat, lon) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -Math.sin(phi) * Math.cos(theta),
    Math.cos(phi),
    Math.sin(phi) * Math.sin(theta)
  );
}

function fibonacciUnitVector(i, total) {
  const y = 1 - ((i + 0.5) / Math.max(1, total)) * 2;
  const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = i * 2.399963229728653;
  return new THREE.Vector3(Math.cos(theta) * radiusAtY, y, Math.sin(theta) * radiusAtY);
}

function createEnergyBridge({
  from,
  to,
  arcLift = 2.0,
  arcSide = 0,
  color = '#00ddff',
  opacity = 0.42,
  packetCount = 3,
  packetSpeed = 0.24,
  packetSize = 0.14,
  reverse = false
}) {
  const start = from.clone();
  const end = to.clone();
  const mid = start.clone().lerp(end, 0.5);
  mid.y += arcLift;
  mid.z += arcSide;

  const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
  const points = curve.getPoints(36);
  const lineGeo = new THREE.BufferGeometry().setFromPoints(points);
  const lineMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const line = new THREE.Line(lineGeo, lineMat);

  const packetGeo = new THREE.BoxGeometry(packetSize * 1.4, packetSize * 1.4, packetSize * 1.4);
  const packetMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  const group = new THREE.Group();
  group.add(line);

  const packets = [];
  for (let i = 0; i < packetCount; i += 1) {
    const mesh = new THREE.Mesh(packetGeo, packetMat);
    group.add(mesh);
    packets.push({
      mesh,
      phase: i / Math.max(1, packetCount)
    });
  }

  return {
    group,
    curve,
    line,
    lineMat,
    packetMat,
    packets,
    baseOpacity: opacity,
    packetSpeed,
    reverse,
    update(time, speedBoost = 1) {
      for (const p of packets) {
        let u = (p.phase + time * packetSpeed * speedBoost) % 1;
        if (reverse) u = 1 - u;
        curve.getPoint(u, p.mesh.position);
        p.mesh.rotation.y = time * 2.2;
      }
    },
    setEndpoints(newFrom, newTo) {
      const m = newFrom.clone().lerp(newTo, 0.5);
      m.y += arcLift;
      m.z += arcSide;
      curve.v0.copy(newFrom);
      curve.v1.copy(m);
      curve.v2.copy(newTo);
      const pts = curve.getPoints(36);
      line.geometry.setFromPoints(pts);
    },
    setHighlighted(isHighlighted, isDimmed) {
      lineMat.opacity = isHighlighted ? Math.min(1, opacity * 2.2) : isDimmed ? opacity * 0.22 : opacity;
      packetMat.opacity = isDimmed ? 0.25 : 0.98;
    }
  };
}

/**
 * Interactive 3D Cyberpunk WebGL engine for the Scruple Ecosystem Universe.
 */
export class EcosystemSceneEngine {
  constructor(container, data, callbacks = {}) {
    this.container = container;
    this.data = data;
    this.callbacks = callbacks;

    this.timelineProgress = LIVE_TIMELINE_PROGRESS;
    this.growthState = computeGrowthState(data, this.timelineProgress);
    this.currentBlockchainRadius = this.growthState.blockchainRadius;
    this.autoRotate = true;
    this.selectedId = null;
    this.hoveredId = null;
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    this.visibility = {
      nodes: true,
      ecash: true,
      sidechains: true,
      wallets: true,
      mining: true,
      gaming: true,
      apps: true,
      hardware: true,
      labels: true
    };

    this.interactiveMeshes = [];
    this.entityRegistry = new Map();
    this.bridges = [];
    this.walletEntries = [];
    this.appEntries = [];
    this.hardwareEntries = [];
    this.poolEntries = [];
    this.guardianEntries = [];
    this.futureMintEntries = [];
    this.bftChords = [];
    this.shockwaves = [];
    this.flyingBlocks = [];
    this.labelAnchors = [];

    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.blockPulse = 0;
    this.ecashPulse = 0;
    this.zkPulse = 0;
    this.bftRoundTimer = 0;
    this.autoMineTimer = 1.6; // Launches first forged block shortly after load
    this.sterlingPulseTimer = 1.1; // Ambient activation/voting pulse ripple
    this.bftSigningSubset = [0, 1, 2, 3];

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(-9, -9);
    this.pointerDownPos = null;
    this.cameraAnim = null;
    this.disposed = false;
    this.rafId = null;

    this.#initRenderer();
    this.#buildBackdrop();
    this.#buildBlockchainSphere();
    this.#buildEcashMintBank();
    this.#buildMultisigChain();
    this.#buildSidechains();
    this.#buildWalletsAndApps();
    this.#buildMiningForge();
    this.#buildProjectedFutureMints();
    this.#applyGrowthState(true);
    this.#bindEvents();
    this.#startLoop();
  }

  #initRenderer() {
    const width = Math.max(320, this.container.clientWidth || 960);
    const height = Math.max(320, this.container.clientHeight || 640);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#090b15');
    this.scene.fog = new THREE.FogExp2('#090b15', 0.0082);

    const isPortrait = width / height < 0.85;
    this.camera = new THREE.PerspectiveCamera(isPortrait ? 56 : 46, width / height, 0.1, 260);
    if (isPortrait) {
      // Pull back and center between Sterling Scruple, L1, and the eCash Vault Bank
      this.camera.position.set(0.0, 24.5, 64.0);
    } else {
      this.camera.position.copy(CAMERA_PRESETS.overview.position);
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.container.appendChild(this.renderer.domElement);

    // Cyberpunk rim + key lighting
    const ambient = new THREE.AmbientLight('#c2d1f7', 0.85);
    const keyLight = new THREE.PointLight('#00ddff', 48, 95, 1.45);
    keyLight.position.set(-12, 16, 20);
    const bankLight = new THREE.PointLight('#c084fc', 44, 75, 1.45);
    bankLight.position.set(MINT_CENTER.x + 2, MINT_CENTER.y + 8, MINT_CENTER.z + 12);
    const forgeLight = new THREE.PointLight('#ff9f00', 34, 70, 1.5);
    forgeLight.position.set(-4, -9, 10);
    const sterlingKeyLight = new THREE.PointLight('#d8e6f5', 22, 36, 1.45);
    sterlingKeyLight.position.set(
      STERLING_CENTER.x + 6.4,
      STERLING_CENTER.y + 6.8,
      STERLING_CENTER.z + 9.8
    );
    const sterlingRimLight = new THREE.PointLight('#38f29c', 26, 30, 1.45);
    sterlingRimLight.position.set(
      STERLING_CENTER.x - 6.2,
      STERLING_CENTER.y + 2.6,
      STERLING_CENTER.z - 5.4
    );
    const sterlingAccentLight = new THREE.PointLight('#ff2a6d', 11, 22, 1.55);
    sterlingAccentLight.position.set(
      STERLING_CENTER.x - 3.0,
      STERLING_CENTER.y - 5.0,
      STERLING_CENTER.z + 4.8
    );
    const fillLight = new THREE.DirectionalLight('#93c5fd', 0.55);
    fillLight.position.set(8, 18, 16);
    this.scene.add(
      ambient,
      keyLight,
      bankLight,
      forgeLight,
      sterlingKeyLight,
      sterlingRimLight,
      sterlingAccentLight,
      fillLight
    );

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    if (isPortrait) {
      this.controls.target.set(-0.5, 0.0, 0.5);
    } else {
      this.controls.target.copy(CAMERA_PRESETS.overview.target);
    }
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = 74;
    this.controls.maxPolarAngle = Math.PI * 0.88;
    this.controls.autoRotate = !this.reducedMotion && this.autoRotate;
    this.controls.autoRotateSpeed = 0.3;

    this.controls.addEventListener('start', () => {
      this.cameraAnim = null;
    });

    try {
      this.composer = new EffectComposer(this.renderer);
      this.renderPass = new RenderPass(this.scene, this.camera);
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.36,
        0.48,
        0.36
      );
      this.outputPass = new OutputPass();
      this.composer.addPass(this.renderPass);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(this.outputPass);
    } catch {
      this.composer = null;
    }
  }

  #buildBackdrop() {
    // Deep cyber-space starfield
    const count = 1350;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color('#7dd3fc'),
      new THREE.Color('#c4b5fd'),
      new THREE.Color('#fde68a'),
      new THREE.Color('#dce0ec')
    ];

    for (let i = 0; i < count; i += 1) {
      const r = 48 + Math.random() * 95;
      const u = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      positions[i * 3] = r * s * Math.cos(theta);
      positions[i * 3 + 1] = r * u;
      positions[i * 3 + 2] = r * s * Math.sin(theta);

      const c = palette[i % palette.length];
      const bright = 0.35 + Math.random() * 0.65;
      colors[i * 3] = c.r * bright;
      colors[i * 3 + 1] = c.g * bright;
      colors[i * 3 + 2] = c.b * bright;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.starfield = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        size: 0.22,
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      })
    );
    this.scene.add(this.starfield);

    // Subtle cyberpunk synthwave perspective grid below the mining belt
    const grid = new THREE.GridHelper(78, 36, '#1e3a5f', '#171d36');
    grid.position.y = -8.2;
    grid.material.transparent = true;
    grid.material.opacity = 0.28;
    this.scene.add(grid);

    const cyanTex = createGlowTexture('rgba(0, 221, 255, 0.28)', 'rgba(0, 124, 250, 0.08)');
    if (cyanTex) {
      this.l1Aura = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: cyanTex,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      this.l1Aura.scale.set(16, 16, 1);
      this.scene.add(this.l1Aura);
    }

    const violetTex = createGlowTexture('rgba(168, 85, 247, 0.28)', 'rgba(98, 37, 178, 0.08)');
    if (violetTex) {
      this.l2Aura = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: violetTex,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      this.l2Aura.position.copy(MINT_CENTER);
      this.l2Aura.scale.set(13, 13, 1);
      this.scene.add(this.l2Aura);
    }

    const sterlingTex = createGlowTexture('rgba(56, 242, 156, 0.2)', 'rgba(148, 186, 224, 0.05)');
    if (sterlingTex) {
      this.sterlingAura = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: sterlingTex,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      this.sterlingAura.position.set(STERLING_CENTER.x, STERLING_CENTER.y, STERLING_CENTER.z - 1.4);
      this.sterlingAura.scale.set(13.5, 13.5, 1);
      this.scene.add(this.sterlingAura);
    }
  }

  #registerEntity({ id, kind, name, subtitle, color, mesh, group, meta, labelPriority = 1, positionFn }) {
    if (mesh) {
      mesh.userData.entityId = id;
      this.interactiveMeshes.push(mesh);
    }
    const entry = {
      id,
      kind,
      name,
      subtitle,
      color,
      mesh,
      group,
      meta,
      labelPriority,
      positionFn:
        positionFn ||
        (() => {
          const v = new THREE.Vector3();
          (group || mesh).getWorldPosition(v);
          return v;
        })
    };
    this.entityRegistry.set(id, entry);
    this.labelAnchors.push(entry);
    return entry;
  }

  #buildBlockchainSphere() {
    this.blockchainGroup = new THREE.Group();
    this.scene.add(this.blockchainGroup);

    this.blockchainShellGroup = new THREE.Group();
    this.blockchainGroup.add(this.blockchainShellGroup);

    this.blockchainFresnelMat = createFresnelMaterial('#0a1b3d', '#00ddff', 0.9, 2.2);
    this.blockchainSphereMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 48),
      this.blockchainFresnelMat
    );
    this.blockchainShellGroup.add(this.blockchainSphereMesh);

    this.blockchainWire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.018, 2),
      new THREE.MeshBasicMaterial({
        color: '#00ddff',
        wireframe: true,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.blockchainShellGroup.add(this.blockchainWire);

    // Inner quantum core crystal (SQIsign + BLAKE3)
    this.blockchainCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#00a8e8',
        emissiveIntensity: 0.95,
        metalness: 0.45,
        roughness: 0.18
      })
    );
    this.blockchainShellGroup.add(this.blockchainCore);

    // Node beacons instanced mesh on the expanding L1 sphere
    this.nodesLayerGroup = new THREE.Group();
    this.blockchainGroup.add(this.nodesLayerGroup);

    this.nodeDirections = [];
    this.nodeReachableFlags = [];
    const peers = Array.isArray(this.data?.nodes?.peers) ? this.data.nodes.peers : [];
    const geoPeers = peers.filter((p) => p.lat !== null && p.lon !== null);
    for (let i = 0; i < MAX_NODE_BEACONS; i += 1) {
      if (i < geoPeers.length) {
        const p = geoPeers[i];
        const jitterLat = ((i * 37) % 11 - 5) * 0.45;
        const jitterLon = ((i * 53) % 11 - 5) * 0.45;
        this.nodeDirections.push(latLonToUnitVector(p.lat + jitterLat, p.lon + jitterLon));
        this.nodeReachableFlags.push(Boolean(p.reachable));
      } else {
        this.nodeDirections.push(fibonacciUnitVector(i, MAX_NODE_BEACONS));
        this.nodeReachableFlags.push(i % 3 === 0);
      }
    }

    this.nodeBeacons = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.115, 0),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.96 }),
      MAX_NODE_BEACONS
    );
    this.nodeBeacons.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const reachableCol = new THREE.Color('#38f29c');
    const knownCol = new THREE.Color('#00ddff');
    for (let i = 0; i < MAX_NODE_BEACONS; i += 1) {
      this.nodeBeacons.setColorAt(i, this.nodeReachableFlags[i] ? reachableCol : knownCol);
    }
    if (this.nodeBeacons.instanceColor) this.nodeBeacons.instanceColor.needsUpdate = true;
    this.nodesLayerGroup.add(this.nodeBeacons);

    // P2P Gossip mesh edges
    const gossipPositions = new Float32Array(MAX_GOSSIP_EDGES * 2 * 3);
    const gossipGeo = new THREE.BufferGeometry();
    gossipGeo.setAttribute('position', new THREE.BufferAttribute(gossipPositions, 3));
    gossipGeo.setDrawRange(0, 0);
    this.gossipMesh = new THREE.LineSegments(
      gossipGeo,
      new THREE.LineBasicMaterial({
        color: '#00ddff',
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.nodesLayerGroup.add(this.gossipMesh);

    // Equatorial Confirmed Block-Chain Ring (chained 3D neon-edged Block Cubes!)
    this.blockRingGroup = new THREE.Group();
    this.blockRingGroup.rotation.x = 0.24;
    this.blockRingGroup.rotation.z = -0.12;
    this.blockchainGroup.add(this.blockRingGroup);

    this.blockTrack = new THREE.Mesh(
      new THREE.TorusGeometry(1.36, 0.018, 8, 96),
      new THREE.MeshBasicMaterial({
        color: '#00ddff',
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.blockTrack.rotation.x = Math.PI / 2;
    this.blockRingGroup.add(this.blockTrack);

    this.blockCubes = [];
    const cubeGeo = new THREE.BoxGeometry(0.36, 0.36, 0.36);
    const cubeEdges = new THREE.EdgesGeometry(cubeGeo);
    for (let i = 0; i < 16; i += 1) {
      const isTip = i === 0;
      const mat = new THREE.MeshStandardMaterial({
        color: isTip ? '#164e63' : '#13274a',
        emissive: isTip ? '#38f29c' : '#007cfa',
        emissiveIntensity: isTip ? 1.1 : 0.55,
        roughness: 0.25,
        metalness: 0.5
      });
      const cube = new THREE.Mesh(cubeGeo, mat);
      const edgeLine = new THREE.LineSegments(
        cubeEdges,
        new THREE.LineBasicMaterial({ color: isTip ? '#38f29c' : '#00ddff' })
      );
      cube.add(edgeLine);
      this.blockRingGroup.add(cube);
      this.blockCubes.push({ mesh: cube, angle: (i / 16) * Math.PI * 2, isTip });
    }

    this.#registerEntity({
      id: 'blockchain',
      kind: 'blockchain',
      name: 'Scruple L1 Blockchain',
      subtitle: 'Expanding P2P Node Core · Chained Blocks',
      color: '#00ddff',
      mesh: this.blockchainSphereMesh,
      group: this.blockchainGroup,
      labelPriority: 0,
      meta: { kind: 'blockchain' },
      positionFn: () => new THREE.Vector3(0, this.currentBlockchainRadius + 0.95, 0)
    });
  }

  #buildEcashMintBank() {
    this.ecashLayerGroup = new THREE.Group();
    this.scene.add(this.ecashLayerGroup);

    const mint = this.data?.mint ?? FALLBACK_MINT;
    this.mintGroup = new THREE.Group();
    this.mintGroup.position.copy(MINT_CENTER);
    // Angle the bank facade slightly toward the viewer & L1 blockchain
    this.mintGroup.rotation.y = -0.32;
    this.ecashLayerGroup.add(this.mintGroup);

    // Cyberpunk Vault Bank Fortress (columns, vault door, neon pediment!)
    this.bankModel = buildCyberVaultBank({
      primaryColor: '#c084fc',
      accentColor: '#38f29c',
      scale: 1.0
    });
    this.mintGroup.add(this.bankModel.root);

    // 5 Guardian Cryptographic Key-Towers stationed in a perimeter ring around the Bank
    this.guardianRingGroup = new THREE.Group();
    this.guardianRingGroup.position.y = -0.35;
    this.mintGroup.add(this.guardianRingGroup);

    const guardTrack = new THREE.Mesh(
      new THREE.TorusGeometry(4.75, 0.025, 10, 80),
      new THREE.MeshBasicMaterial({
        color: '#a855f7',
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    guardTrack.rotation.x = Math.PI / 2;
    this.guardianRingGroup.add(guardTrack);

    const guardians =
      Array.isArray(mint.guardians) && mint.guardians.length > 0
        ? mint.guardians
        : FALLBACK_MINT.guardians;

    const guardianRadius = 4.75;

    guardians.forEach((g, idx) => {
      const baseAngle = (idx / guardians.length) * Math.PI * 2 + 0.3;
      const isOnline = g.online !== false;
      const sentinel = buildGuardianSentinel({ online: isOnline });
      this.guardianRingGroup.add(sentinel.root);

      // Signing laser beam from Guardian Key-Tower into the Bank's Vault Door
      const spokeGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.3, 0),
        new THREE.Vector3(guardianRadius, 0.55, 0)
      ]);
      const spokeMat = new THREE.LineBasicMaterial({
        color: '#c084fc',
        transparent: true,
        opacity: 0.4,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const spoke = new THREE.Line(spokeGeo, spokeMat);
      this.guardianRingGroup.add(spoke);

      const entry = {
        idx,
        guardian: g,
        baseAngle,
        radius: guardianRadius,
        group: sentinel.root,
        keyGroup: sentinel.keyGroup,
        keyMat: sentinel.keyMat,
        ring: sentinel.ring,
        spoke,
        spokeMat
      };
      this.guardianEntries.push(entry);

      this.#registerEntity({
        id: `guardian-${g.guardian_id || idx + 1}`,
        kind: 'guardian',
        name: g.name,
        subtitle: `Guardian Key #${g.guardian_id || idx + 1} · ML-DSA-65`,
        color: '#e879f9',
        mesh: sentinel.hitMesh,
        group: sentinel.root,
        labelPriority: 2,
        meta: { kind: 'guardian', guardian: g, mint },
        positionFn: () => {
          const v = new THREE.Vector3();
          sentinel.root.getWorldPosition(v);
          v.y += 1.25;
          return v;
        }
      });
    });

    // Pentagram BFT consensus chords linking the 5 Guardian Key-Towers
    for (let i = 0; i < this.guardianEntries.length; i += 1) {
      for (let j = i + 1; j < this.guardianEntries.length; j += 1) {
        const chordGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(),
          new THREE.Vector3()
        ]);
        const chordMat = new THREE.LineBasicMaterial({
          color: '#ffd43b',
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const line = new THREE.Line(chordGeo, chordMat);
        this.guardianRingGroup.add(line);
        this.bftChords.push({ i, j, line, mat: chordMat });
      }
    }

    this.#registerEntity({
      id: 'mint-primary',
      kind: 'mint',
      name: mint.name || 'eCash Mint Bank (L2)',
      subtitle: `${mint.threshold}-of-${mint.guardians_total} Federated Vault Bank`,
      color: '#c084fc',
      mesh: this.bankModel.hitMesh,
      group: this.mintGroup,
      labelPriority: 0,
      meta: { kind: 'mint', mint },
      positionFn: () => new THREE.Vector3(MINT_CENTER.x, MINT_CENTER.y + 3.05, MINT_CENTER.z)
    });
  }

  #buildMultisigChain() {
    // Physical 3D interlocking metal chain + central 4-of-5 xsl2: Multisig Vault Padlock
    // chaining the Federated eCash Bank directly to the Layer-1 Blockchain Sphere!
    this.multisigChain = buildMultisigChainBridge({
      from: new THREE.Vector3(this.currentBlockchainRadius * 0.96, 0.3, 0.3),
      to: new THREE.Vector3(MINT_CENTER.x - 2.35, MINT_CENTER.y - 0.15, MINT_CENTER.z),
      color: '#00ddff',
      accentColor: '#c084fc',
      linkCount: 16,
      sag: -1.35,
      showPadlock: true
    });
    this.ecashLayerGroup.add(this.multisigChain.group);
    this.bridges.push({
      id: 'bridge-multisig-chain',
      endpoints: ['blockchain', 'mint-primary', 'multisig-bridge'],
      bridge: this.multisigChain
    });

    const mint = this.data?.mint ?? FALLBACK_MINT;
    this.#registerEntity({
      id: 'multisig-bridge',
      kind: 'multisig',
      name: `${mint.threshold}-of-${mint.guardians_total} xsl2: Multisig`,
      subtitle: 'Cold/Hot Vault Chain Anchor',
      color: '#ffd43b',
      mesh: this.multisigChain.padlockHitMesh,
      group: this.multisigChain.padlockGroup,
      labelPriority: 1,
      meta: { kind: 'multisig', mint },
      positionFn: () => {
        const v = new THREE.Vector3();
        this.multisigChain.padlockGroup.getWorldPosition(v);
        v.y += 1.05;
        return v;
      }
    });
  }

  #buildSidechains() {
    this.sidechainsLayerGroup = new THREE.Group();
    this.scene.add(this.sidechainsLayerGroup);

    const sidechains =
      Array.isArray(this.data?.sidechains) && this.data.sidechains.length > 0
        ? this.data.sidechains
        : ECOSYSTEM_SIDECHAINS;
    const sterling = sidechains.find((s) => s.id === 'sidechain-sterling') ?? sidechains[0];
    if (!sterling) return;
    this.sterlingMeta = sterling;

    // Monumental Cyberpunk Guy Fawkes Mask commanding the left flank of the universe
    this.sterlingGroup = new THREE.Group();
    this.sterlingGroup.position.copy(STERLING_CENTER);
    // Angle slightly right toward the viewer & central L1 sphere for a heroic 3/4 portrait
    this.sterlingGroup.rotation.y = 0.34;
    this.sidechainsLayerGroup.add(this.sterlingGroup);

    const isActivating = sterling.status === 'ACTIVATING';
    this.sterlingActivating = isActivating;
    this.sterlingModel = buildSterlingGuyFawkesMask({
      silverColor: sterling.silverColor || '#bccad8',
      neonColor: sterling.color || '#38f29c',
      crimsonColor: sterling.accentColor || '#ff2a6d',
      scale: 1.08,
      activating: isActivating
    });
    this.sterlingGroup.add(this.sterlingModel.root);

    this.#registerEntity({
      id: sterling.id,
      kind: 'sidechain',
      name: sterling.name,
      subtitle: isActivating
        ? 'Activating · Voting'
        : 'ZK-STARK Shielded Privacy Sidechain',
      color: sterling.color || '#38f29c',
      mesh: this.sterlingModel.hitMesh,
      group: this.sterlingGroup,
      labelPriority: 0,
      meta: { kind: 'sidechain', sidechain: sterling },
      positionFn: () =>
        new THREE.Vector3(STERLING_CENTER.x, STERLING_CENTER.y + 3.25, STERLING_CENTER.z)
    });

    // SIP-0303 Trustless ZK-STARK Vault Bridge linking L1 Blockchain -> Sterling Scruple
    this.sterlingBridge = buildZkVaultBridge({
      from: new THREE.Vector3(-this.currentBlockchainRadius * 0.98, 0.3, 0.25),
      to: new THREE.Vector3(STERLING_CENTER.x + 2.55, STERLING_CENTER.y - 0.12, STERLING_CENTER.z),
      l1Color: '#00ddff',
      shieldColor: sterling.color || '#38f29c',
      silverColor: sterling.silverColor || '#dce6f2',
      sag: -1.35,
      showGate: true,
      activating: isActivating
    });
    this.sidechainsLayerGroup.add(this.sterlingBridge.group);
    this.bridges.push({
      id: 'bridge-sterling-vault',
      endpoints: ['blockchain', sterling.id, 'sterling-bridge'],
      bridge: this.sterlingBridge
    });

    this.#registerEntity({
      id: 'sterling-bridge',
      kind: 'zk-bridge',
      name: 'SIP-0303 VaultV3 Bridge',
      subtitle: isActivating
        ? 'Activating (Voting) · 1:1 Trustless STARK Peg'
        : '1:1 Trustless STARK Peg · Forced Escape',
      color: '#38f29c',
      mesh: this.sterlingBridge.gateHitMesh,
      group: this.sterlingBridge.gateGroup,
      labelPriority: 1,
      meta: { kind: 'zk-bridge', sidechain: sterling },
      positionFn: () => {
        const v = new THREE.Vector3();
        this.sterlingBridge.gateGroup.getWorldPosition(v);
        v.y += 1.1;
        return v;
      }
    });

    // RandomX Merge-Mining AuxProof tether ascending from the Mining Belt to Sterling Scruple
    this.sterlingMergeBridge = createEnergyBridge({
      from: new THREE.Vector3(-10.4, -4.6, 4.4),
      to: new THREE.Vector3(STERLING_CENTER.x + 1.1, STERLING_CENTER.y - 2.35, STERLING_CENTER.z + 0.4),
      arcLift: -0.6,
      color: '#ffd43b',
      opacity: 0.32,
      packetCount: 3,
      packetSpeed: 0.2,
      packetSize: 0.11
    });
    this.sidechainsLayerGroup.add(this.sterlingMergeBridge.group);
    this.bridges.push({
      id: 'bridge-sterling-mergemine',
      endpoints: ['solo-miners', sterling.id],
      bridge: this.sterlingMergeBridge
    });
  }

  #buildWalletsAndApps() {
    this.walletsLayerGroup = new THREE.Group();
    this.scene.add(this.walletsLayerGroup);

    this.appsLayerGroup = new THREE.Group();
    this.scene.add(this.appsLayerGroup);

    this.gamingLayerGroup = new THREE.Group();
    this.scene.add(this.gamingLayerGroup);

    this.hardwareLayerGroup = new THREE.Group();
    this.scene.add(this.hardwareLayerGroup);

    const appPositions = new Map();
    const apps = Array.isArray(this.data?.apps) ? this.data.apps : ECOSYSTEM_APPS;

    const fixedAppCoords = {
      'app-electuary': new THREE.Vector3(-8.4, 3.8, 6.2),
      'app-explorer': new THREE.Vector3(-4.2, 10.2, -5.2),
      'app-pools': new THREE.Vector3(1.8, -8.6, 7.6),
      'app-talk': new THREE.Vector3(9.4, 9.6, -6.2),
      'app-p2p-trading': new THREE.Vector3(-12.2, 5.2, -7.2),
      'app-scruplex': new THREE.Vector3(-12.2, 5.2, -7.2),
      'app-graindrop': new THREE.Vector3(-11.4, -3.4, -8.8),
      'app-pow-faucet': new THREE.Vector3(-14.6, -1.6, -5.4),
      'app-payjoin': new THREE.Vector3(-2.8, 12.6, -7.4),
      'app-satoshi-stacks': new THREE.Vector3(12.6, 4.4, -9.6),
      'app-casino': new THREE.Vector3(15.6, 8.6, -6.8)
    };

    apps.forEach((app, idx) => {
      const pos =
        fixedAppCoords[app.id] ??
        new THREE.Vector3(
          Math.cos(app.orbitAngle ?? idx) * 16,
          ((idx % 3) - 1) * 4.5,
          Math.sin(app.orbitAngle ?? idx) * 14
        );
      appPositions.set(app.id, pos);

      const isGaming = /^Gaming/i.test(app.category || '');
      const parentGroup = isGaming ? this.gamingLayerGroup : this.appsLayerGroup;
      const cyberApp = buildCyberApp(app);
      cyberApp.root.position.copy(pos);
      parentGroup.add(cyberApp.root);

      let targetPos = new THREE.Vector3(0, 0, 0);
      if (app.connectsTo?.includes('mining-belt')) {
        targetPos = new THREE.Vector3(0, -4.6, 3.8);
      } else if (app.connectsTo?.includes('mint-primary')) {
        targetPos = MINT_CENTER.clone();
      }
      const bridge = createEnergyBridge({
        from: pos,
        to: targetPos,
        arcLift: 1.4,
        color: app.color || '#38bdf8',
        opacity: 0.24,
        packetCount: 2,
        packetSpeed: 0.16,
        packetSize: 0.1
      });
      parentGroup.add(bridge.group);
      this.bridges.push({
        id: `bridge-${app.id}`,
        endpoints: [app.id, app.connectsTo?.[0] || 'blockchain'],
        bridge
      });

      this.appEntries.push({
        app,
        group: cyberApp.root,
        parentGroup,
        isGaming,
        spinner: cyberApp.spinner,
        bridge,
        basePos: pos.clone(),
        idx
      });

      this.#registerEntity({
        id: app.id,
        kind: 'app',
        name: app.name,
        subtitle: app.category,
        color: app.color || '#38bdf8',
        mesh: cyberApp.hitMesh,
        group: cyberApp.root,
        labelPriority: 2,
        meta: { kind: 'app', app },
        positionFn: () => {
          const v = new THREE.Vector3();
          cyberApp.root.getWorldPosition(v);
          v.y += 1.05;
          return v;
        }
      });
    });

    const walletCoords = {
      'scruple-android': new THREE.Vector3(7.6, 6.2, 4.4),
      'scruple-pay': new THREE.Vector3(8.2, -4.2, 5.4),
      'scruple-cash': new THREE.Vector3(23.8, 3.2, 2.8),
      'scruple-core': new THREE.Vector3(-8.8, 1.4, 2.8),
      'scruple-wallet': new THREE.Vector3(-7.4, -2.0, 6.4),
      'scruple-chrome': new THREE.Vector3(-6.4, 6.8, 4.8),
      'scrumple': new THREE.Vector3(5.4, 9.4, 4.0),
      'garner-wallet': new THREE.Vector3(-10.2, 4.8, 7.2),
      'garner-extension': new THREE.Vector3(-10.8, 0.8, 6.8)
    };

    const wallets = Array.isArray(this.data?.wallets) ? this.data.wallets : ECOSYSTEM_WALLETS;

    wallets.forEach((w, idx) => {
      const pos = walletCoords[w.id] ?? new THREE.Vector3(-8 - idx, 2, 4);
      const model = buildCyberWallet(w);
      model.root.position.copy(pos);
      this.walletsLayerGroup.add(model.root);

      const walletBridges = [];
      for (const targetId of w.connectsTo ?? []) {
        let toVec = new THREE.Vector3(0, 0, 0);
        let bridgeColor = w.color;
        let lift = 1.6;
        if (targetId === 'mint-primary') {
          toVec = MINT_CENTER.clone();
          bridgeColor = '#c084fc';
          lift = 1.9;
        } else if (targetId === 'blockchain') {
          toVec = new THREE.Vector3(0, 0, 0);
          bridgeColor = '#00ddff';
          lift = 1.4;
        } else if (appPositions.has(targetId)) {
          toVec = appPositions.get(targetId).clone();
          bridgeColor = '#7dd3fc';
          lift = 0.8;
        }

        const bridge = createEnergyBridge({
          from: pos,
          to: toVec,
          arcLift: lift,
          color: bridgeColor,
          opacity: 0.5,
          packetCount: 3,
          packetSpeed: targetId === 'mint-primary' ? 0.34 : 0.22,
          packetSize: 0.12
        });
        this.walletsLayerGroup.add(bridge.group);
        walletBridges.push({ targetId, bridge });
        this.bridges.push({
          id: `bridge-${w.id}-${targetId}`,
          endpoints: [w.id, targetId],
          bridge
        });
      }

      this.walletEntries.push({
        wallet: w,
        group: model.root,
        bridges: walletBridges,
        basePos: pos.clone(),
        idx
      });

      this.#registerEntity({
        id: w.id,
        kind: 'wallet',
        name: w.name,
        subtitle:
          w.rail === 'dual'
            ? 'L1 + eCash Wallet'
            : w.rail === 'ecash'
              ? 'eCash-Only Wallet'
              : 'L1 Chain Wallet',
        color: w.color,
        mesh: model.hitMesh,
        group: model.root,
        labelPriority: 1,
        meta: { kind: 'wallet', wallet: w },
        positionFn: () => {
          const v = new THREE.Vector3();
          model.root.getWorldPosition(v);
          v.y += 1.15;
          return v;
        }
      });
    });

    // Physical hardware devices (ESP32 T-Display firmware suite, etc.)
    const hardwareCoords = {
      'hw-ttgo-tdisplay': new THREE.Vector3(1.2, 7.4, 9.2)
    };
    const hardware = Array.isArray(this.data?.hardware)
      ? this.data.hardware
      : ECOSYSTEM_HARDWARE;

    hardware.forEach((hw, idx) => {
      const pos = hardwareCoords[hw.id] ?? new THREE.Vector3(-3 + idx * 2.2, 6.4, 9.4);
      const model = buildCyberHardware(hw);
      model.root.position.copy(pos);
      this.hardwareLayerGroup.add(model.root);

      const hwBridges = [];
      for (const targetId of hw.connectsTo ?? []) {
        let toVec = new THREE.Vector3(0, 0, 0);
        let bridgeColor = hw.color || '#fbbf24';
        let lift = 1.3;
        if (targetId === 'mint-primary') {
          toVec = MINT_CENTER.clone();
          bridgeColor = '#c084fc';
          lift = 1.8;
        } else if (appPositions.has(targetId)) {
          toVec = appPositions.get(targetId).clone();
          lift = 0.9;
        }
        const bridge = createEnergyBridge({
          from: pos,
          to: toVec,
          arcLift: lift,
          color: bridgeColor,
          opacity: 0.42,
          packetCount: 2,
          packetSpeed: 0.24,
          packetSize: 0.1
        });
        this.hardwareLayerGroup.add(bridge.group);
        hwBridges.push({ targetId, bridge });
        this.bridges.push({
          id: `bridge-${hw.id}-${targetId}`,
          endpoints: [hw.id, targetId],
          bridge
        });
      }

      this.hardwareEntries.push({
        hardware: hw,
        group: model.root,
        bridges: hwBridges,
        basePos: pos.clone(),
        idx
      });

      this.#registerEntity({
        id: hw.id,
        kind: 'hardware',
        name: hw.name,
        subtitle: hw.category,
        color: hw.color || '#fbbf24',
        mesh: model.hitMesh,
        group: model.root,
        labelPriority: 2,
        meta: { kind: 'hardware', hardware: hw },
        positionFn: () => {
          const v = new THREE.Vector3();
          model.root.getWorldPosition(v);
          v.y += 1.05;
          return v;
        }
      });
    });
  }

  #buildMiningForge() {
    this.miningLayerGroup = new THREE.Group();
    this.scene.add(this.miningLayerGroup);

    const pools = this.data?.pools?.list?.length ? this.data.pools.list : FALLBACK_POOLS;
    const beltY = -4.9;
    const beltRadius = 11.4;

    const beltMesh = new THREE.Mesh(
      new THREE.TorusGeometry(beltRadius, 0.032, 10, 120),
      new THREE.MeshBasicMaterial({
        color: '#ff9f00',
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    beltMesh.rotation.x = Math.PI / 2;
    beltMesh.position.y = beltY;
    this.miningLayerGroup.add(beltMesh);

    // Constellation of tiny glowing CPU miner workstations orbiting the mining belt
    const soloCount = 150;
    const soloPos = new Float32Array(soloCount * 3);
    const soloCol = new Float32Array(soloCount * 3);
    const amberA = new THREE.Color('#ff9f00');
    const amberB = new THREE.Color('#ffd43b');
    for (let i = 0; i < soloCount; i += 1) {
      const angle = (i / soloCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
      const r = beltRadius + (Math.random() - 0.5) * 2.8;
      const y = beltY + (Math.random() - 0.5) * 1.2;
      soloPos[i * 3] = Math.cos(angle) * r;
      soloPos[i * 3 + 1] = y;
      soloPos[i * 3 + 2] = Math.sin(angle) * r;
      const c = i % 2 === 0 ? amberA : amberB;
      soloCol[i * 3] = c.r;
      soloCol[i * 3 + 1] = c.g;
      soloCol[i * 3 + 2] = c.b;
    }
    const soloGeo = new THREE.BufferGeometry();
    soloGeo.setAttribute('position', new THREE.BufferAttribute(soloPos, 3));
    soloGeo.setAttribute('color', new THREE.BufferAttribute(soloCol, 3));
    this.soloCloud = new THREE.Points(
      soloGeo,
      new THREE.PointsMaterial({
        size: 0.24,
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.miningLayerGroup.add(this.soloCloud);

    // Solo CPU Miners Hub — Cyberpunk CPU Chip & Heatsink Tower
    this.soloHubPos = new THREE.Vector3(-7.4, beltY + 0.25, 8.4);
    this.soloRig = buildSoloCpuRig();
    this.soloRig.root.position.copy(this.soloHubPos);
    this.miningLayerGroup.add(this.soloRig.root);

    const soloBridge = createEnergyBridge({
      from: this.soloHubPos,
      to: new THREE.Vector3(0, -1.0, 0),
      arcLift: -0.9,
      color: '#ff9f00',
      opacity: 0.52,
      packetCount: 5,
      packetSpeed: 0.3,
      packetSize: 0.14
    });
    this.miningLayerGroup.add(soloBridge.group);
    this.bridges.push({
      id: 'bridge-solo-miners',
      endpoints: ['solo-miners', 'blockchain'],
      bridge: soloBridge
    });

    const soloPct = this.data?.mining?.soloSharePct ?? 72.5;
    this.#registerEntity({
      id: 'solo-miners',
      kind: 'solo',
      name: 'Solo CPU Miners',
      subtitle: `${soloPct.toFixed(1)}% Hashrate · Forging Blocks`,
      color: '#ff9f00',
      mesh: this.soloRig.hitMesh,
      group: this.soloRig.root,
      labelPriority: 1,
      meta: { kind: 'solo', mining: this.data?.mining },
      positionFn: () => new THREE.Vector3(this.soloHubPos.x, this.soloHubPos.y + 1.55, this.soloHubPos.z)
    });

    // Individual Mining Pools as Cyberpunk Server Rig Arrays, scaled by share %
    const sortedPools = [...pools].sort(
      (a, b) => (b.stats?.network_share_pct ?? 0) - (a.stats?.network_share_pct ?? 0)
    );

    sortedPools.forEach((pool, idx) => {
      const angle = -0.35 + (idx / Math.max(1, sortedPools.length)) * (Math.PI * 1.62);
      const pos = new THREE.Vector3(
        Math.cos(angle) * beltRadius,
        beltY + Math.sin(idx * 1.7) * 0.4,
        Math.sin(angle) * beltRadius
      );

      const share = Math.max(0.2, Number(pool.stats?.network_share_pct ?? 0.5));
      const rigScale = Math.min(1.42, Math.max(0.68, 0.62 + Math.sqrt(share) * 0.18));
      const color = pool.color || '#ff9f00';

      const rig = buildMiningPoolRig({ color, scale: rigScale });
      rig.root.position.copy(pos);
      rig.root.lookAt(0, pos.y, 0);
      this.miningLayerGroup.add(rig.root);

      const packetCount = share >= 10 ? 5 : share >= 3 ? 3 : 2;
      const bridge = createEnergyBridge({
        from: pos,
        to: new THREE.Vector3(0, -1.0, 0),
        arcLift: -0.8,
        color,
        opacity: Math.min(0.6, 0.24 + share * 0.018),
        packetCount,
        packetSpeed: 0.2 + Math.min(0.22, share * 0.01),
        packetSize: Math.min(0.14, 0.08 + share * 0.003)
      });
      this.miningLayerGroup.add(bridge.group);
      this.bridges.push({
        id: `bridge-pool-${pool.id}`,
        endpoints: [`pool-${pool.id}`, 'blockchain'],
        bridge
      });

      this.poolEntries.push({
        pool,
        idx,
        pos: pos.clone(),
        rigScale,
        group: rig.root,
        rig,
        bridge
      });

      this.#registerEntity({
        id: `pool-${pool.id}`,
        kind: 'pool',
        name: pool.name,
        subtitle: `${share.toFixed(1)}% share · ${pool.fee_pct ?? 1}% fee`,
        color,
        mesh: rig.hitMesh,
        group: rig.root,
        labelPriority: idx < 4 ? 1 : 2,
        meta: { kind: 'pool', pool },
        positionFn: () => new THREE.Vector3(pos.x, pos.y + 1.45 * rigScale + 0.25, pos.z)
      });
    });
  }

  #buildProjectedFutureMints() {
    this.futureMintsGroup = new THREE.Group();
    this.ecashLayerGroup.add(this.futureMintsGroup);

    for (const fm of PROJECTED_FUTURE_MINTS) {
      const pos = new THREE.Vector3(...fm.offset);
      const bank = buildCyberVaultBank({
        primaryColor: fm.color,
        accentColor: '#ffd43b',
        scale: 0.56
      });
      bank.root.position.copy(pos);
      bank.root.visible = false;
      this.futureMintsGroup.add(bank.root);

      // PQ-HTLC atomic swap conduit to Primary GrowNostr Vault Bank
      const htlcBridge = createEnergyBridge({
        from: pos,
        to: MINT_CENTER,
        arcLift: 1.5,
        color: '#ffd43b',
        opacity: 0.52,
        packetCount: 3,
        packetSpeed: 0.34,
        packetSize: 0.13
      });
      htlcBridge.group.visible = false;
      this.futureMintsGroup.add(htlcBridge.group);

      // Physical 3D multisig chain anchoring the projected branch bank to L1!
      const l1Chain = buildMultisigChainBridge({
        from: new THREE.Vector3(0, 0, 0),
        to: pos,
        color: fm.color,
        accentColor: '#ffd43b',
        linkCount: 12,
        sag: -1.1,
        showPadlock: false
      });
      l1Chain.group.visible = false;
      this.futureMintsGroup.add(l1Chain.group);

      this.futureMintEntries.push({ fm, group: bank.root, bank, htlcBridge, l1Chain });
      this.bridges.push({ id: `htlc-${fm.id}`, endpoints: [fm.id, 'mint-primary'], bridge: htlcBridge });
      this.bridges.push({ id: `l1-${fm.id}`, endpoints: [fm.id, 'blockchain'], bridge: l1Chain });

      this.#registerEntity({
        id: fm.id,
        kind: 'future-mint',
        name: fm.name,
        subtitle: `${fm.threshold}-of-${fm.guardians_total} Branch Mint`,
        color: fm.color,
        mesh: bank.hitMesh,
        group: bank.root,
        labelPriority: 2,
        meta: { kind: 'future-mint', futureMint: fm },
        positionFn: () => new THREE.Vector3(pos.x, pos.y + 1.9, pos.z)
      });
    }
  }

  /**
   * Launch a freshly forged 3D Glowing Block Cube out of a Mining Pool Rig or the Solo CPU Rig,
   * flying in a dramatic arc straight into the Layer-1 Blockchain ring and triggering a confirmation pulse!
   */
  #launchForgedBlock(preferPool = false) {
    if (!this.visibility.mining) return;

    // Pick a miner source weighted naturally toward Solo CPU Miners (~65%) or an active Mining Pool
    const activePools = this.poolEntries.filter((p) => p.group.visible);
    let sourcePos = this.soloHubPos.clone().add(new THREE.Vector3(0, 1.1, 0));
    let blockColor = '#ffd43b';

    if (activePools.length > 0 && (preferPool || Math.random() > 0.55)) {
      // Weighted pick toward higher-share pools (top pools appear first)
      const pickIdx = Math.min(activePools.length - 1, Math.floor(Math.pow(Math.random(), 1.8) * activePools.length));
      const chosen = activePools[pickIdx];
      sourcePos = chosen.pos.clone().add(new THREE.Vector3(0, 1.2 * chosen.rigScale, 0));
      blockColor = chosen.pool.color || '#00ddff';
    }

    // Target a point on the L1 Blockchain's equatorial block ring
    const ringAngle = this.elapsed * 0.16 + Math.PI * 0.35;
    const ringR = this.currentBlockchainRadius * 1.36;
    const destPos = new THREE.Vector3(
      Math.cos(ringAngle) * ringR,
      0.3,
      Math.sin(ringAngle) * ringR
    );

    const mid = sourcePos.clone().lerp(destPos, 0.5);
    mid.y += 3.2;
    const curve = new THREE.QuadraticBezierCurve3(sourcePos, mid, destPos);

    const blockGeo = new THREE.BoxGeometry(0.48, 0.48, 0.48);
    const blockMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: blockColor,
      emissiveIntensity: 1.5,
      metalness: 0.35,
      roughness: 0.15
    });
    const mesh = new THREE.Mesh(blockGeo, blockMat);
    const wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(blockGeo),
      new THREE.LineBasicMaterial({ color: '#ffffff' })
    );
    mesh.add(wire);
    mesh.position.copy(sourcePos);
    this.scene.add(mesh);

    // Subtle flight arc guide line that fades out as the block lands
    const trailGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(28));
    const trailMat = new THREE.LineBasicMaterial({
      color: blockColor,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const trail = new THREE.Line(trailGeo, trailMat);
    this.scene.add(trail);

    this.flyingBlocks.push({
      mesh,
      wire,
      trail,
      trailMat,
      curve,
      color: blockColor,
      age: 0,
      duration: 1.25
    });
  }

  #syncNodesGeometry(radius, visibleCount) {
    const dummy = new THREE.Object3D();
    const shellR = radius * 1.032;
    const count = Math.min(MAX_NODE_BEACONS, Math.max(0, Math.round(visibleCount)));

    for (let i = 0; i < MAX_NODE_BEACONS; i += 1) {
      if (i < count) {
        const dir = this.nodeDirections[i];
        dummy.position.set(dir.x * shellR, dir.y * shellR, dir.z * shellR);
        dummy.lookAt(0, 0, 0);
        const s = this.nodeReachableFlags[i] ? 1.15 : 0.78;
        dummy.scale.set(s, s, s);
      } else {
        dummy.position.set(0, 0, 0);
        dummy.scale.set(0, 0, 0);
      }
      dummy.updateMatrix();
      this.nodeBeacons.setMatrixAt(i, dummy.matrix);
    }
    this.nodeBeacons.instanceMatrix.needsUpdate = true;

    const posAttr = this.gossipMesh.geometry.getAttribute('position');
    const arr = posAttr.array;
    let edgeCount = 0;
    const sampleMax = Math.min(count, 130);
    const maxChordSq = (radius * 0.62) ** 2;

    for (let i = 0; i < sampleMax && edgeCount < MAX_GOSSIP_EDGES; i += 1) {
      const a = this.nodeDirections[i];
      const ax = a.x * shellR;
      const ay = a.y * shellR;
      const az = a.z * shellR;
      let linksForI = 0;
      for (let j = i + 1; j < sampleMax && linksForI < 4 && edgeCount < MAX_GOSSIP_EDGES; j += 1) {
        const b = this.nodeDirections[j];
        const bx = b.x * shellR;
        const by = b.y * shellR;
        const bz = b.z * shellR;
        const dx = ax - bx;
        const dy = ay - by;
        const dz = az - bz;
        if (dx * dx + dy * dy + dz * dz <= maxChordSq) {
          const offset = edgeCount * 6;
          arr[offset] = ax;
          arr[offset + 1] = ay;
          arr[offset + 2] = az;
          arr[offset + 3] = bx;
          arr[offset + 4] = by;
          arr[offset + 5] = bz;
          edgeCount += 1;
          linksForI += 1;
        }
      }
    }
    posAttr.needsUpdate = true;
    this.gossipMesh.geometry.setDrawRange(0, edgeCount * 2);

    // Keep the physical Multisig Chain anchored cleanly to the expanding L1 sphere surface!
    if (this.multisigChain) {
      this.multisigChain.setEndpoints(
        new THREE.Vector3(radius * 0.98, 0.25, 0.3),
        new THREE.Vector3(MINT_CENTER.x - 2.35, MINT_CENTER.y - 0.15, MINT_CENTER.z)
      );
    }
    if (this.sterlingBridge) {
      this.sterlingBridge.setEndpoints(
        new THREE.Vector3(-radius * 0.98, 0.3, 0.25),
        new THREE.Vector3(STERLING_CENTER.x + 2.55, STERLING_CENTER.y - 0.12, STERLING_CENTER.z)
      );
    }
    for (const fm of this.futureMintEntries) {
      const target = new THREE.Vector3(...fm.fm.offset);
      const dir = target.clone().normalize();
      fm.l1Chain.setEndpoints(dir.multiplyScalar(radius * 0.98), target);
    }
  }

  #applyGrowthState(immediate = false) {
    const gs = this.growthState;
    if (immediate) {
      this.currentBlockchainRadius = gs.blockchainRadius;
    }

    const showPrimaryMint = this.visibility.ecash && gs.mintActive;
    this.mintGroup.visible = showPrimaryMint;
    this.multisigChain.group.visible = showPrimaryMint;
    if (this.l2Aura) this.l2Aura.visible = showPrimaryMint;

    const showSterling =
      this.visibility.sidechains &&
      gs.progress >= (this.sterlingMeta?.launchedAtProgress ?? 0.66);
    if (this.sidechainsLayerGroup) {
      this.sidechainsLayerGroup.visible = showSterling;
    }
    if (this.sterlingMergeBridge) {
      this.sterlingMergeBridge.group.visible = showSterling && this.visibility.mining;
    }
    if (this.sterlingAura) {
      this.sterlingAura.visible = showSterling;
    }

    for (const entry of this.futureMintEntries) {
      const show = this.visibility.ecash && gs.progress >= entry.fm.appearAtProgress;
      entry.group.visible = show;
      entry.htlcBridge.group.visible = show;
      entry.l1Chain.group.visible = show;
    }

    this.poolEntries.forEach((entry, idx) => {
      const active = this.visibility.mining && idx < gs.activePoolCount;
      entry.group.visible = active;
      entry.bridge.group.visible = active;
    });

    for (const entry of this.walletEntries) {
      const launched = gs.progress >= (entry.wallet.launchedAtProgress ?? 0);
      const needsMint = entry.wallet.rail === 'ecash';
      const show = this.visibility.wallets && launched && (!needsMint || gs.mintActive);
      entry.group.visible = show;
      for (const b of entry.bridges) {
        const showBridge =
          show && (b.targetId !== 'mint-primary' || (this.visibility.ecash && gs.mintActive));
        b.bridge.group.visible = showBridge;
      }
    }

    for (const entry of this.appEntries) {
      const layerVisible = entry.isGaming ? this.visibility.gaming : this.visibility.apps;
      const needsMint = entry.app.connectsTo?.includes('mint-primary');
      const mintReady = !needsMint || (this.visibility.ecash && gs.mintActive);
      const show = layerVisible && mintReady && gs.progress >= (entry.app.launchedAtProgress ?? 0);
      entry.group.visible = show;
      entry.bridge.group.visible = show;
    }

    for (const entry of this.hardwareEntries) {
      const show =
        this.visibility.hardware &&
        gs.progress >= (entry.hardware.launchedAtProgress ?? 0);
      entry.group.visible = show;
      for (const b of entry.bridges) b.bridge.group.visible = show;
    }

    this.nodesLayerGroup.visible = this.visibility.nodes;
    this.miningLayerGroup.visible = this.visibility.mining;
    this.appsLayerGroup.visible = this.visibility.apps;
    this.gamingLayerGroup.visible = this.visibility.gaming;
    this.walletsLayerGroup.visible = this.visibility.wallets;
    this.hardwareLayerGroup.visible = this.visibility.hardware;
    this.ecashLayerGroup.visible = this.visibility.ecash;

    this.#syncNodesGeometry(this.currentBlockchainRadius, gs.visibleNodeBeacons);
  }

  #spawnShockwave(center, color = '#00ddff', startScale = 1.0, endScale = 9.0, maxOpacity = 0.56, duration = 1.45) {
    const geo = new THREE.RingGeometry(0.96, 1.03, 72);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity: maxOpacity,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(center);
    mesh.lookAt(this.camera.position);
    this.scene.add(mesh);
    this.shockwaves.push({
      mesh,
      mat,
      age: 0,
      duration,
      startScale,
      endScale,
      maxOpacity
    });
  }

  // ---- Public API ----

  setTimelineProgress(progress) {
    this.timelineProgress = Math.max(0, Math.min(1, Number(progress)));
    this.growthState = computeGrowthState(this.data, this.timelineProgress);
    this.#applyGrowthState(false);
    return this.growthState;
  }

  setVisibility(key, value) {
    if (key in this.visibility) {
      this.visibility[key] = Boolean(value);
      this.#applyGrowthState(false);
    }
  }

  setAutoRotate(enabled) {
    this.autoRotate = Boolean(enabled);
    if (this.controls) {
      this.controls.autoRotate = !this.reducedMotion && this.autoRotate;
    }
  }

  setSelected(entityId) {
    this.selectedId = entityId || null;
    for (const item of this.bridges) {
      if (!this.selectedId) {
        item.bridge.setHighlighted(false, false);
      } else {
        const connected = item.endpoints.includes(this.selectedId);
        item.bridge.setHighlighted(connected, !connected);
      }
    }
  }

  focusPreset(presetKey) {
    const preset = CAMERA_PRESETS[presetKey];
    if (!preset) return;
    const w = this.container.clientWidth || 960;
    const h = this.container.clientHeight || 640;
    const isPortrait = w / h < 0.85;
    if (isPortrait && presetKey === 'overview') {
      this.#animateCameraTo(new THREE.Vector3(0.0, 24.5, 64.0), new THREE.Vector3(-0.5, 0.0, 0.5), 850);
      return;
    }
    this.#animateCameraTo(preset.position, preset.target, 850);
  }

  focusEntity(entityId) {
    const entry = this.entityRegistry.get(entityId);
    if (!entry) return;
    if (entry.id === 'blockchain') {
      this.focusPreset('blockchain');
      return;
    }
    if (entry.id === 'mint-primary') {
      this.focusPreset('ecash');
      return;
    }
    if (entry.id === 'sidechain-sterling') {
      this.focusPreset('sidechains');
      return;
    }
    const center = new THREE.Vector3();
    (entry.group || entry.mesh).getWorldPosition(center);
    const dir = this.camera.position.clone().sub(center).normalize();
    if (dir.lengthSq() < 0.01) dir.set(0.3, 0.4, 0.85).normalize();
    const dist =
      entry.kind === 'guardian' || entry.kind === 'multisig' || entry.kind === 'zk-bridge'
        ? 8.0
        : entry.kind === 'pool'
          ? 9.5
          : 10.5;
    const dest = center.clone().addScaledVector(dir, dist);
    dest.y = Math.max(dest.y, center.y + 2.2);
    this.#animateCameraTo(dest, center, 800);
  }

  triggerBlockMined() {
    this.#launchForgedBlock(false);
    this.blockPulse = 0.85;
    this.#spawnShockwave(
      new THREE.Vector3(0, 0, 0),
      '#00ddff',
      this.currentBlockchainRadius * 0.92,
      this.currentBlockchainRadius * 2.3
    );
  }

  triggerEcashPulse() {
    this.ecashPulse = 1.0;
    this.#spawnShockwave(MINT_CENTER, '#c084fc', 2.4, 7.6);
    this.#spawnShockwave(MINT_CENTER, '#38f29c', 1.8, 5.8);
  }

  triggerZkProofPulse() {
    this.zkPulse = 1.0;
    this.#spawnShockwave(STERLING_CENTER, '#38f29c', 2.4, 8.4);
    this.#spawnShockwave(STERLING_CENTER, '#dce6f2', 1.7, 6.2);
    this.#spawnShockwave(STERLING_CENTER, '#ff2a6d', 1.2, 4.4);
  }

  updateLiveData(nextData) {
    this.data = nextData;
    this.growthState = computeGrowthState(this.data, this.timelineProgress);
    this.#applyGrowthState(false);
  }

  #animateCameraTo(destPos, destTarget, durationMs = 800) {
    this.cameraAnim = {
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      endPos: destPos.clone(),
      endTarget: destTarget.clone(),
      startTime: performance.now(),
      duration: durationMs
    };
  }

  #bindEvents() {
    const dom = this.renderer.domElement;

    this._onResize = () => {
      if (this.disposed) return;
      const w = Math.max(320, this.container.clientWidth || 960);
      const h = Math.max(320, this.container.clientHeight || 640);
      this.camera.fov = w / h < 0.85 ? 56 : 46;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      if (this.composer) this.composer.setSize(w, h);
    };

    this._onPointerMove = (ev) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      this.#checkHover();
    };

    this._onPointerDown = (ev) => {
      this.pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    this._onPointerUp = (ev) => {
      if (!this.pointerDownPos) return;
      const dx = ev.clientX - this.pointerDownPos.x;
      const dy = ev.clientY - this.pointerDownPos.y;
      this.pointerDownPos = null;
      if (dx * dx + dy * dy > 36) return;

      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      const hitId = this.#pickEntityId();
      if (hitId) {
        this.setSelected(hitId);
        this.callbacks.onSelect?.(this.entityRegistry.get(hitId));
      } else if (this.selectedId) {
        this.setSelected(null);
        this.callbacks.onSelect?.(null);
      }
    };

    this._resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(this._onResize) : null;
    this._resizeObserver?.observe(this.container);
    window.addEventListener('resize', this._onResize);
    dom.addEventListener('pointermove', this._onPointerMove);
    dom.addEventListener('pointerdown', this._onPointerDown);
    dom.addEventListener('pointerup', this._onPointerUp);
  }

  #pickEntityId() {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const visibleTargets = this.interactiveMeshes.filter((m) => {
      let cur = m;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    });
    const hits = this.raycaster.intersectObjects(visibleTargets, false);
    if (hits.length === 0) return null;
    return hits[0].object?.userData?.entityId ?? null;
  }

  #checkHover() {
    const hitId = this.#pickEntityId();
    if (hitId !== this.hoveredId) {
      this.hoveredId = hitId;
      this.renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      this.callbacks.onHover?.(hitId ? this.entityRegistry.get(hitId) : null);
    }
  }

  #projectLabels() {
    if (!this.callbacks.onLabelsFrame) return;
    if (!this.visibility.labels) {
      this.callbacks.onLabelsFrame([]);
      return;
    }
    const width = this.container.clientWidth || 960;
    const height = this.container.clientHeight || 640;
    const temp = new THREE.Vector3();
    const labels = [];

    for (const entry of this.labelAnchors) {
      let cur = entry.group || entry.mesh;
      let isVisible = true;
      while (cur) {
        if (!cur.visible) {
          isVisible = false;
          break;
        }
        cur = cur.parent;
      }
      if (!isVisible) continue;

      temp.copy(entry.positionFn());
      const dist = temp.distanceTo(this.camera.position);
      temp.project(this.camera);
      if (temp.z > 1 || temp.z < -1) continue;

      const x = (temp.x * 0.5 + 0.5) * width;
      const y = (-temp.y * 0.5 + 0.5) * height;
      if (x < -80 || x > width + 80 || y < -40 || y > height + 40) continue;

      const isPortrait = width / height < 0.85;
      const isActive = entry.id === this.selectedId || entry.id === this.hoveredId;
      // On narrow mobile screens, keep labels minimal (only core landmarks + tapped object)
      const showByDist = isPortrait
        ? isActive || entry.labelPriority === 0 || (entry.labelPriority === 1 && dist < 34)
        : isActive ||
          entry.labelPriority === 0 ||
          (entry.labelPriority === 1 && dist < 46) ||
          (entry.labelPriority === 2 && dist < 26);

      if (!showByDist) continue;

      labels.push({
        id: entry.id,
        kind: entry.kind,
        name: entry.name,
        subtitle: entry.subtitle,
        color: entry.color,
        x,
        y,
        active: isActive,
        priority: entry.labelPriority
      });
    }

    this.callbacks.onLabelsFrame(labels);
  }

  #startLoop() {
    const tick = () => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);

      const dt = Math.min(0.05, this.clock.getDelta());
      const speedMult = this.reducedMotion ? 0.2 : 1.0;
      this.elapsed += dt * speedMult;

      // 1. Expanding L1 Blockchain Node Sphere & Chained Block Cubes
      const targetR = this.growthState.blockchainRadius;
      const radiusDiff = targetR - this.currentBlockchainRadius;
      if (Math.abs(radiusDiff) > 0.002) {
        this.currentBlockchainRadius += radiusDiff * Math.min(1, dt * 6.5);
        this.#syncNodesGeometry(this.currentBlockchainRadius, this.growthState.visibleNodeBeacons);
      }
      const r = this.currentBlockchainRadius;
      this.blockchainShellGroup.scale.setScalar(r);
      this.blockchainWire.rotation.y += dt * 0.08 * speedMult;
      this.blockchainWire.rotation.x += dt * 0.03 * speedMult;
      this.blockchainCore.rotation.y -= dt * 0.45 * speedMult;
      this.blockchainCore.rotation.x += dt * 0.22 * speedMult;
      this.nodesLayerGroup.rotation.y += dt * 0.045 * speedMult;
      if (this.l1Aura) {
        const auraScale = r * 3.1 + this.blockPulse * 2.0;
        this.l1Aura.scale.set(auraScale, auraScale, 1);
      }

      const ringR = r * 1.36;
      this.blockTrack.scale.setScalar(r);
      for (const bc of this.blockCubes) {
        const a = bc.angle + this.elapsed * 0.16;
        bc.mesh.position.set(Math.cos(a) * ringR, 0, Math.sin(a) * ringR);
        bc.mesh.rotation.y = -a;
      }

      // 2. Pulse decay
      if (this.blockPulse > 0.001) this.blockPulse = Math.max(0, this.blockPulse - dt * 0.9);
      if (this.ecashPulse > 0.001) this.ecashPulse = Math.max(0, this.ecashPulse - dt * 0.9);
      if (this.zkPulse > 0.001) this.zkPulse = Math.max(0, this.zkPulse - dt * 0.85);
      this.blockchainFresnelMat.uniforms.uTime.value = this.elapsed;
      this.blockchainFresnelMat.uniforms.uPulse.value = this.blockPulse;

      // 2b. Animate Sterling Scruple Cyberpunk Guy Fawkes Mask, Activation Heartbeat & Ambient Ripples
      if (this.sterlingModel && this.sidechainsLayerGroup?.visible) {
        this.sterlingModel.update(this.elapsed, dt * speedMult, this.zkPulse);
      }
      if (this.sterlingAura && this.sterlingAura.visible) {
        const beat = this.sterlingActivating ? 0.5 - 0.5 * Math.cos(this.elapsed * 2.4) : 0.35;
        const sc = 12.2 + beat * 4.8 + this.zkPulse * 3.4;
        this.sterlingAura.scale.set(sc, sc, 1);
        this.sterlingAura.material.opacity = this.sterlingActivating ? 0.52 + beat * 0.48 : 0.85;
      }
      if (this.sterlingActivating && !this.reducedMotion && this.sidechainsLayerGroup?.visible) {
        this.sterlingPulseTimer -= dt;
        if (this.sterlingPulseTimer <= 0) {
          this.sterlingPulseTimer = 2.62;
          this.#spawnShockwave(STERLING_CENTER, '#38f29c', 2.55, 5.8, 0.28, 1.85);
          this.#spawnShockwave(STERLING_CENTER, '#ffd43b', 2.95, 4.7, 0.16, 1.35);
        }
      }

      // 3. Animate Cyberpunk Vault Bank + 5 Guardian Key-Towers + 4-of-5 BFT Consensus
      if (this.bankModel) {
        this.bankModel.vaultWheel.rotation.z -= dt * (0.65 + this.ecashPulse * 4.5) * speedMult;
        this.bankModel.crest.rotation.y += dt * 1.2 * speedMult;
        this.bankModel.hallMat.emissiveIntensity = 0.32 + this.ecashPulse * 0.7;
      }

      this.bftRoundTimer += dt * speedMult;
      if (this.bftRoundTimer > 2.4) {
        this.bftRoundTimer = 0;
        const excluded = Math.floor(this.elapsed / 2.4) % Math.max(1, this.guardianEntries.length);
        this.bftSigningSubset = this.guardianEntries
          .map((_, idx) => idx)
          .filter((idx) => idx !== excluded);
      }

      const gPositions = [];
      for (const ge of this.guardianEntries) {
        const a = ge.baseAngle + this.elapsed * 0.14;
        const x = Math.cos(a) * ge.radius;
        const z = Math.sin(a) * ge.radius;
        ge.group.position.set(x, 0, z);
        ge.keyGroup.rotation.y += dt * 1.4 * speedMult;
        ge.keyGroup.position.y = 0.56 + Math.sin(this.elapsed * 2.2 + ge.idx) * 0.08;
        gPositions.push(ge.group.position);

        const posAttr = ge.spoke.geometry.getAttribute('position');
        posAttr.setXYZ(0, 0, 0.3, 0);
        posAttr.setXYZ(1, x, 0.55, z);
        posAttr.needsUpdate = true;

        const inQuorum = this.bftSigningSubset.includes(ge.idx);
        ge.spokeMat.opacity = inQuorum
          ? 0.56 + 0.32 * Math.sin(this.elapsed * 5.0 + ge.idx)
          : 0.1;
        ge.keyMat.emissiveIntensity = inQuorum ? 1.55 + this.ecashPulse * 0.8 : 0.45;
      }

      for (const ch of this.bftChords) {
        const pA = gPositions[ch.i];
        const pB = gPositions[ch.j];
        if (!pA || !pB) continue;
        const attr = ch.line.geometry.getAttribute('position');
        attr.setXYZ(0, pA.x, 0.5, pA.z);
        attr.setXYZ(1, pB.x, 0.5, pB.z);
        attr.needsUpdate = true;
        const bothSigning =
          this.bftSigningSubset.includes(ch.i) && this.bftSigningSubset.includes(ch.j);
        ch.mat.opacity = bothSigning ? 0.42 + 0.2 * Math.sin(this.elapsed * 4.2) : 0.05;
      }

      // 4. Animate Projected Future Branch Banks
      for (const fm of this.futureMintEntries) {
        if (!fm.group.visible) continue;
        fm.bank.vaultWheel.rotation.z += dt * 0.7 * speedMult;
        fm.bank.crest.rotation.y -= dt * 1.1 * speedMult;
      }

      // 5. Gentle hover & mechanical animations on Wallets, Apps, and Mining Rigs
      for (const wa of this.walletEntries) {
        if (!wa.group.visible) continue;
        wa.group.position.y = wa.basePos.y + Math.sin(this.elapsed * 1.1 + wa.idx * 1.4) * 0.14;
        wa.group.rotation.y = Math.sin(this.elapsed * 0.5 + wa.idx) * 0.38;
      }
      for (const ae of this.appEntries) {
        if (!ae.group.visible) continue;
        ae.group.position.y = ae.basePos.y + Math.cos(this.elapsed * 0.95 + ae.idx) * 0.12;
        if (ae.spinner) ae.spinner.rotation.z += dt * 0.85 * speedMult;
      }
      for (const he of this.hardwareEntries) {
        if (!he.group.visible) continue;
        he.group.position.y = he.basePos.y + Math.sin(this.elapsed * 1.05 + he.idx) * 0.1;
        he.group.rotation.y = Math.sin(this.elapsed * 0.45 + he.idx) * 0.3;
      }

      if (this.soloCloud) this.soloCloud.rotation.y += dt * 0.03 * speedMult;
      if (this.soloRig) {
        this.soloRig.halo.rotation.z -= dt * 0.65 * speedMult;
        this.soloRig.candidateBlock.rotation.y += dt * 1.4 * speedMult;
        this.soloRig.candidateBlock.rotation.x += dt * 0.9 * speedMult;
        const buildScale = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(this.elapsed * 3.0));
        this.soloRig.candidateBlock.scale.setScalar(buildScale);
      }

      for (const pe of this.poolEntries) {
        if (!pe.group.visible) continue;
        pe.rig.turbine.rotation.z -= dt * 1.2 * speedMult;
        pe.rig.candidateBlock.rotation.y += dt * 1.5 * speedMult;
        pe.rig.candidateBlock.rotation.x += dt * 0.8 * speedMult;
        pe.rig.ledBars.forEach((bar, bIdx) => {
          const blink = 0.45 + 0.95 * (0.5 + 0.5 * Math.sin(this.elapsed * 5.2 + pe.idx * 1.7 + bIdx * 1.1));
          bar.material.emissiveIntensity = blink;
        });
      }

      // 6. Periodic automatic Block Forging from Miners -> Blockchain!
      if (!this.reducedMotion) {
        this.autoMineTimer -= dt;
        if (this.autoMineTimer <= 0) {
          this.autoMineTimer = 4.2;
          this.#launchForgedBlock(false);
        }
      }

      // Animate flying forged blocks soaring from miners into the L1 Blockchain ring
      for (let i = this.flyingBlocks.length - 1; i >= 0; i -= 1) {
        const fb = this.flyingBlocks[i];
        fb.age += dt;
        const p = Math.min(1, fb.age / fb.duration);
        const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        fb.curve.getPoint(eased, fb.mesh.position);
        fb.mesh.rotation.x += dt * 4.5;
        fb.mesh.rotation.y += dt * 5.2;
        fb.trailMat.opacity = (1 - p) * 0.55;
        if (p >= 1) {
          // Block locked into the L1 Blockchain!
          this.blockPulse = Math.max(this.blockPulse, 0.75);
          this.#spawnShockwave(
            fb.mesh.position.clone(),
            fb.color,
            0.35,
            3.2
          );
          this.scene.remove(fb.mesh, fb.trail);
          fb.mesh.geometry.dispose();
          fb.mesh.material.dispose();
          fb.wire.geometry.dispose();
          fb.wire.material.dispose();
          fb.trail.geometry.dispose();
          fb.trailMat.dispose();
          this.flyingBlocks.splice(i, 1);
        }
      }

      // 7. Animate Multisig Chain, SIP-0303 ZK Vault Bridge + all Energy Bridges
      const boost = 1 + this.blockPulse * 1.4 + this.ecashPulse * 1.4 + this.zkPulse * 1.6;
      if (this.multisigChain && this.multisigChain.group.visible) {
        this.multisigChain.update(this.elapsed, boost, this.bftSigningSubset);
      }
      if (this.sterlingBridge && this.sidechainsLayerGroup?.visible) {
        this.sterlingBridge.update(this.elapsed, 1 + this.zkPulse * 2.0 + this.blockPulse * 0.8);
      }
      for (const item of this.bridges) {
        if (item.bridge === this.multisigChain || item.bridge === this.sterlingBridge) continue;
        if (item.bridge.group.visible) {
          item.bridge.update(this.elapsed, boost);
        }
      }

      // 8. Shockwaves
      for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
        const sw = this.shockwaves[i];
        sw.age += dt;
        const p = Math.min(1, sw.age / sw.duration);
        const eased = 1 - Math.pow(1 - p, 3);
        const sc = sw.startScale + (sw.endScale - sw.startScale) * eased;
        sw.mesh.scale.setScalar(sc);
        sw.mesh.lookAt(this.camera.position);
        sw.mat.opacity = (1 - p) * (sw.maxOpacity ?? 0.56);
        if (p >= 1) {
          this.scene.remove(sw.mesh);
          sw.mesh.geometry.dispose();
          sw.mat.dispose();
          this.shockwaves.splice(i, 1);
        }
      }

      // 9. Camera fly-to
      if (this.cameraAnim) {
        const p = Math.min(1, (performance.now() - this.cameraAnim.startTime) / this.cameraAnim.duration);
        const eased = 1 - Math.pow(1 - p, 3);
        this.camera.position.lerpVectors(this.cameraAnim.startPos, this.cameraAnim.endPos, eased);
        this.controls.target.lerpVectors(this.cameraAnim.startTarget, this.cameraAnim.endTarget, eased);
        if (p >= 1) this.cameraAnim = null;
      }

      this.controls.update();

      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      this.#projectLabels();
    };

    this.rafId = requestAnimationFrame(tick);
  }

  dispose() {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this._resizeObserver?.disconnect();
    window.removeEventListener('resize', this._onResize);
    const dom = this.renderer?.domElement;
    if (dom) {
      dom.removeEventListener('pointermove', this._onPointerMove);
      dom.removeEventListener('pointerdown', this._onPointerDown);
      dom.removeEventListener('pointerup', this._onPointerUp);
    }
    this.controls?.dispose();
    this.scene?.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    this.composer?.dispose();
    this.renderer?.dispose();
    if (dom && dom.parentNode) dom.parentNode.removeChild(dom);
  }
}
