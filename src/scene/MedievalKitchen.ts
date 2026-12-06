import * as THREE from 'three';
import {
  createAstroneerSkyTexture,
  createAstroneerTavernWoodTextures,
  createAstroneerTerraceTileTextures,
  createContactShadowTexture,
  createStoneCooktopTextures,
} from './textures';
import type { HeatLevel } from '../game/cookingEngine';
import { CauldronMonster } from './CauldronMonster';

export interface KitchenHandles {
  group: THREE.Group;
  cauldronMonster: CauldronMonster;
  cauldronWorldPos: THREE.Vector3;
  servingPassPos: THREE.Vector3;
  waiterStopPos: THREE.Vector3;
  waiterSpawnPos: THREE.Vector3;
  update: (dt: number, elapsed: number, state: {
    heatLevel: HeatLevel;
    stirSpeed: number;
    enchanted: boolean;
    liquidColor: THREE.Color;
    ingredientCount: number;
  }) => void;
  dispose: () => void;
}

/**
 * Builds a stylized low-poly faceted floating rock island using displaced
 * vertices and vertex colors in the vibrant Astroneer coral-salmon-plum
 * terrain palette with mint-emerald cliff mineral patches.
 */
function createFacetedRockIslandGeo(
  radius: number,
  depth: number,
  radialSegs: number,
  seed: number,
): THREE.BufferGeometry {
  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const geo = new THREE.CylinderGeometry(radius, radius * 0.14, depth, radialSegs, 4, false);
  geo.translate(0, -depth * 0.5, 0);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  // Group vertices by rounded position so shared corners displace identically (no cracks!)
  const offsetMap = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const key = `${Math.round(v.x * 100)},${Math.round(v.y * 100)},${Math.round(v.z * 100)}`;
    let off = offsetMap.get(key);
    if (!off) {
      const dist = Math.hypot(v.x, v.z);
      const isTopDeck = v.y > -0.05;
      if (isTopDeck) {
        const edgeFactor = THREE.MathUtils.clamp((dist - radius * 0.62) / (radius * 0.38), 0, 1);
        const angle = Math.atan2(v.z, v.x);
        const rimJitter =
          (Math.sin(angle * 5 + seed) * 0.11 + (rand() - 0.5) * 0.15) * radius * edgeFactor;
        const rScale = dist > 0.01 ? (dist + rimJitter) / dist : 1;
        off = [v.x * (rScale - 1), -edgeFactor * (0.04 + rand() * 0.09), v.z * (rScale - 1)];
      } else {
        const t = Math.abs(v.y) / depth;
        const crag = (0.14 + t * 0.22) * radius;
        const angle = Math.atan2(v.z, v.x);
        const lobe = 1 + Math.sin(angle * 3 + t * 4 + seed) * 0.16 + (rand() - 0.5) * 0.28;
        off = [
          v.x * (lobe - 1) + (rand() - 0.5) * crag * 0.3,
          (rand() - 0.5) * depth * 0.11,
          v.z * (lobe - 1) + (rand() - 0.5) * crag * 0.3,
        ];
      }
      offsetMap.set(key, off);
    }
    pos.setXYZ(i, v.x + off[0], v.y + off[1], v.z + off[2]);
  }

  const nonIndexed = geo.toNonIndexed();
  geo.dispose();
  nonIndexed.computeVertexNormals();

  const nPos = nonIndexed.attributes.position as THREE.BufferAttribute;
  const nNorm = nonIndexed.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(nPos.count * 3);

  const cTopCoral = new THREE.Color('#f06458');
  const cTopRose = new THREE.Color('#e04868');
  const cTopApricot = new THREE.Color('#f78c62');
  const cTopMint = new THREE.Color('#4dd9a5');
  const cSideCrimson = new THREE.Color('#bf3b69');
  const cUnderPlum = new THREE.Color('#66255a');
  const cDeepShadow = new THREE.Color('#401b48');
  const tmp = new THREE.Color();

  for (let i = 0; i < nPos.count; i += 3) {
    const cx = (nPos.getX(i) + nPos.getX(i + 1) + nPos.getX(i + 2)) / 3;
    const cy = (nPos.getY(i) + nPos.getY(i + 1) + nPos.getY(i + 2)) / 3;
    const cz = (nPos.getZ(i) + nPos.getZ(i + 1) + nPos.getZ(i + 2)) / 3;
    const ny = (nNorm.getY(i) + nNorm.getY(i + 1) + nNorm.getY(i + 2)) / 3;

    if (ny > 0.65 && cy > -0.18) {
      const patchWave = Math.sin(cx * 0.85 + cz * 0.7) * Math.cos(cz * 0.6 - cx * 0.45);
      const dist = Math.hypot(cx, cz);
      if (dist > radius * 0.66 && patchWave > 0.36) {
        tmp.copy(cTopMint).offsetHSL(0, 0, (rand() - 0.5) * 0.08);
      } else {
        const pick = rand();
        if (pick < 0.42) tmp.copy(cTopCoral);
        else if (pick < 0.78) tmp.copy(cTopRose);
        else tmp.copy(cTopApricot);
        tmp.offsetHSL((rand() - 0.5) * 0.025, 0, (rand() - 0.5) * 0.07);
      }
    } else {
      const depthT = THREE.MathUtils.clamp(Math.abs(cy) / depth, 0, 1);
      tmp.copy(cSideCrimson).lerp(depthT > 0.55 ? cDeepShadow : cUnderPlum, depthT);
      tmp.offsetHSL((rand() - 0.5) * 0.02, 0, (rand() - 0.5) * 0.06);
    }

    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = tmp.r;
      colors[(i + k) * 3 + 1] = tmp.g;
      colors[(i + k) * 3 + 2] = tmp.b;
    }
  }

  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return nonIndexed;
}

/**
 * Open-Air Medieval Fantasy Tavern Kitchen perched on a Floating Rock Island,
 * styled exclusively in the vibrant Astroneer sunset color palette!
 *
 * Architectural cues drawn directly from the tavern reference:
 *  - Stepped timber-plank tavern bar deck & checkered coral-and-cream stone
 *    dining terrace framed by carved stone curbs (zero walls, open sky!).
 *  - Carved stone-and-oak medieval hearth cooktop with stacked firewood logs,
 *    glowing embers, iron grate, living Purple Cauldron Monster, oak pass board,
 *    and forged brass service bell.
 *  - Open-air timber pergola beams draped with hammered copper pots, braided
 *    garlic, cobalt-and-gold heraldic pennants, and an iron wax-candle chandelier.
 *  - Banded oak wine barrels (one draped with cobalt tavern cloth & candle)
 *    plus a friendly animated green fantasy tavern drake lounging in the hall!
 */
export function buildMedievalKitchen(maxAnisotropy = 4): KitchenHandles {
  const group = new THREE.Group();
  group.name = 'AstroneerMedievalFloatingTavern';

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const woodTex = createAstroneerTavernWoodTextures(maxAnisotropy, 3, 2);
  const deckWoodTex = createAstroneerTavernWoodTextures(maxAnisotropy, 4, 3);
  const terraceTex = createAstroneerTerraceTileTextures(maxAnisotropy, 6, 5);
  const stoneCooktopTex = createStoneCooktopTextures(maxAnisotropy);
  const shadowTex = track(createContactShadowTexture());
  const skyTex = track(createAstroneerSkyTexture());
  track(woodTex.map);
  track(woodTex.bumpMap);
  track(deckWoodTex.map);
  track(deckWoodTex.bumpMap);
  track(terraceTex.map);
  track(terraceTex.bumpMap);
  track(stoneCooktopTex.map);
  track(stoneCooktopTex.bumpMap);

  // --- Shared Faceted Medieval-in-Astroneer-Color Materials ---
  const rockIslandMat = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.84,
      metalness: 0.04,
    }),
  );
  const tavernTimberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdca594,
      map: woodTex.map,
      bumpMap: woodTex.bumpMap,
      bumpScale: 0.02,
      roughness: 0.72,
      metalness: 0.05,
      flatShading: true,
    }),
  );
  const deckPlankMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd69f8f,
      map: deckWoodTex.map,
      bumpMap: deckWoodTex.bumpMap,
      bumpScale: 0.022,
      roughness: 0.75,
      metalness: 0.04,
      flatShading: true,
    }),
  );
  const darkOakMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x623b45,
      roughness: 0.78,
      metalness: 0.06,
      flatShading: true,
    }),
  );
  const terraceTileMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff5ec,
      map: terraceTex.map,
      bumpMap: terraceTex.bumpMap,
      bumpScale: 0.022,
      roughness: 0.78,
      metalness: 0.04,
      flatShading: true,
    }),
  );
  const curbStoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2b2cc,
      roughness: 0.82,
      metalness: 0.05,
      flatShading: true,
    }),
  );
  const carvedStoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8d7ca6,
      roughness: 0.78,
      metalness: 0.08,
      flatShading: true,
    }),
  );
  const cooktopSlabMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2d0df,
      map: stoneCooktopTex.map,
      bumpMap: stoneCooktopTex.bumpMap,
      bumpScale: 0.024,
      roughness: 0.64,
      metalness: 0.08,
      flatShading: true,
    }),
  );
  const ironMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b3554,
      roughness: 0.48,
      metalness: 0.65,
      flatShading: true,
    }),
  );
  const copperMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe3845b,
      roughness: 0.28,
      metalness: 0.72,
      flatShading: true,
    }),
  );
  const brassGoldMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf7c948,
      emissive: 0xd97706,
      emissiveIntensity: 0.22,
      roughness: 0.3,
      metalness: 0.62,
      flatShading: true,
    }),
  );
  const cobaltClothMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4361dc,
      roughness: 0.74,
      metalness: 0.05,
      flatShading: true,
      side: THREE.DoubleSide,
    }),
  );
  const roseClothMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe85a6f,
      roughness: 0.72,
      metalness: 0.05,
      flatShading: true,
      side: THREE.DoubleSide,
    }),
  );
  const waxMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d6,
      roughness: 0.56,
      metalness: 0.02,
      flatShading: true,
    }),
  );
  const candleFlameMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffeb85,
      emissive: 0xffa21a,
      emissiveIntensity: 2.3,
      roughness: 0.16,
      flatShading: true,
    }),
  );
  const flameMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xff7b00,
      emissiveIntensity: 2.1,
      roughness: 0.2,
      flatShading: true,
    }),
  );
  const emberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe84a5f,
      emissive: 0xff5400,
      emissiveIntensity: 1.5,
      roughness: 0.45,
      flatShading: true,
    }),
  );
  const mintCrystalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4dd9a5,
      emissive: 0x1ea878,
      emissiveIntensity: 0.35,
      roughness: 0.28,
      metalness: 0.12,
      flatShading: true,
    }),
  );
  const violetCrystalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9b5de5,
      emissive: 0x5a189a,
      emissiveIntensity: 0.28,
      roughness: 0.36,
      metalness: 0.1,
      flatShading: true,
    }),
  );
  const terracottaMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd96b52,
      roughness: 0.62,
      metalness: 0.06,
      flatShading: true,
    }),
  );
  const garlicMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf6eedf,
      roughness: 0.65,
      metalness: 0.02,
      flatShading: true,
    }),
  );
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    }),
  );

  // 1. OPEN-AIR ASTRONEER SUNSET SKY DOME (No walls, no ceiling!)
  const skyDome = new THREE.Mesh(
    track(new THREE.SphereGeometry(42, 32, 20)),
    track(
      new THREE.MeshBasicMaterial({
        map: skyTex,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    ),
  );
  skyDome.name = 'AstroneerSkyDome';
  group.add(skyDome);

  // Distant Stylized Pastel Fantasy Moons in the Sunset Sky
  const moonGroup = new THREE.Group();
  moonGroup.position.set(-14, 13.5, -24);
  const ringedMoon = new THREE.Mesh(
    track(new THREE.IcosahedronGeometry(3.2, 1)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0x62d6c6,
        emissive: 0x2a7b8c,
        emissiveIntensity: 0.48,
        roughness: 0.6,
        flatShading: true,
        fog: false,
      }),
    ),
  );
  moonGroup.add(ringedMoon);

  const moonRing = new THREE.Mesh(
    track(new THREE.RingGeometry(4.2, 5.9, 28)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0xffd39a,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        fog: false,
      }),
    ),
  );
  moonRing.rotation.x = Math.PI * 0.38;
  moonRing.rotation.y = 0.35;
  moonGroup.add(moonRing);
  group.add(moonGroup);

  const peachMoon = new THREE.Mesh(
    track(new THREE.IcosahedronGeometry(2.0, 1)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0xffb48a,
        emissive: 0xe86b68,
        emissiveIntensity: 0.55,
        roughness: 0.55,
        flatShading: true,
        fog: false,
      }),
    ),
  );
  peachMoon.position.set(16, 11.2, -21);
  group.add(peachMoon);

  // 2. HERO FLOATING ROCK ISLAND (Broad flat summit for the open-air medieval tavern!)
  const heroIslandGeo = track(createFacetedRockIslandGeo(6.4, 4.4, 20, 421));
  const heroIsland = new THREE.Mesh(heroIslandGeo, rockIslandMat);
  heroIsland.receiveShadow = true;
  heroIsland.name = 'FloatingRockIsland';
  group.add(heroIsland);

  // 3. MEDIEVAL TAVERN FLOORING (Directly inspired by tavern.jpg in Astroneer colors!)
  // Wide checkered coral-terracotta & warm-cream stone dining terrace
  const diningTerrace = new THREE.Mesh(
    track(new THREE.CylinderGeometry(4.55, 4.65, 0.024, 12)),
    terraceTileMat,
  );
  diningTerrace.position.set(0, 0.012, -1.15);
  diningTerrace.receiveShadow = true;
  group.add(diningTerrace);

  // Raised warm oak timber-plank bar & kitchen deck under the chef & cooktop
  const barDeck = new THREE.Mesh(
    track(new THREE.BoxGeometry(3.85, 0.036, 2.75)),
    deckPlankMat,
  );
  barDeck.position.set(0, 0.028, -0.58);
  barDeck.receiveShadow = true;
  group.add(barDeck);

  // Stepped carved stone curb blocks bordering the raised timber deck (iconic feature of tavern.jpg!)
  const curbBlockGeo = track(new THREE.BoxGeometry(0.42, 0.095, 0.16));
  // Left curb edge (between bar deck and left dining table)
  for (let i = 0; i < 6; i++) {
    const curb = new THREE.Mesh(curbBlockGeo, curbStoneMat);
    curb.rotation.y = Math.PI / 2;
    curb.position.set(-1.98, 0.048, -1.78 + i * 0.45);
    curb.receiveShadow = true;
    group.add(curb);
  }
  // Right curb edge (between bar deck and right feast table)
  for (let i = 0; i < 6; i++) {
    const curb = new THREE.Mesh(curbBlockGeo, curbStoneMat);
    curb.rotation.y = Math.PI / 2;
    curb.position.set(1.98, 0.048, -1.78 + i * 0.45);
    curb.receiveShadow = true;
    group.add(curb);
  }
  // Back stone curb along the rear edge behind the bar
  for (let i = 0; i < 8; i++) {
    const curb = new THREE.Mesh(curbBlockGeo, curbStoneMat);
    curb.position.set(-1.62 + i * 0.46, 0.048, -1.96);
    curb.receiveShadow = true;
    group.add(curb);
  }

  // 4. ORBITING SMALLER FLOATING ROCK ISLETS AROUND THE CHASM
  interface DriftingRock {
    group: THREE.Group;
    baseY: number;
    phase: number;
    amp: number;
    rotSpeed: number;
  }
  const driftingRocks: DriftingRock[] = [];
  const satelliteConfigs: Array<{
    pos: [number, number, number];
    radius: number;
    depth: number;
    seed: number;
    hasCrystal?: boolean;
  }> = [
    { pos: [-8.2, 0.85, -5.8], radius: 1.6, depth: 2.0, seed: 11, hasCrystal: true },
    { pos: [8.4, 1.35, -5.0], radius: 1.8, depth: 2.2, seed: 23, hasCrystal: true },
    { pos: [-8.8, -0.5, 2.6], radius: 1.4, depth: 1.7, seed: 37 },
    { pos: [8.9, -0.1, 2.9], radius: 1.5, depth: 1.9, seed: 53, hasCrystal: true },
    { pos: [0.6, 2.0, -10.5], radius: 2.3, depth: 2.9, seed: 67, hasCrystal: true },
    { pos: [-4.8, -1.5, -9.0], radius: 1.15, depth: 1.5, seed: 79 },
    { pos: [5.1, 2.7, -9.6], radius: 1.3, depth: 1.6, seed: 97 },
    { pos: [-2.8, 0.5, 8.8], radius: 1.7, depth: 2.0, seed: 113, hasCrystal: true },
  ];

  const miniCrystalGeo = track(new THREE.ConeGeometry(0.18, 0.65, 5));
  for (let i = 0; i < satelliteConfigs.length; i++) {
    const cfg = satelliteConfigs[i];
    const satGroup = new THREE.Group();
    satGroup.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);

    const satRock = new THREE.Mesh(
      track(createFacetedRockIslandGeo(cfg.radius, cfg.depth, 10, cfg.seed)),
      rockIslandMat,
    );
    satGroup.add(satRock);

    if (cfg.hasCrystal) {
      const c1 = new THREE.Mesh(miniCrystalGeo, i % 2 === 0 ? mintCrystalMat : violetCrystalMat);
      c1.position.set(0.15, 0.28, -0.1);
      c1.rotation.z = -0.18;
      satGroup.add(c1);

      const c2 = new THREE.Mesh(miniCrystalGeo, brassGoldMat);
      c2.scale.setScalar(0.54);
      c2.position.set(-0.22, 0.16, 0.18);
      c2.rotation.z = 0.26;
      satGroup.add(c2);
    }

    group.add(satGroup);
    driftingRocks.push({
      group: satGroup,
      baseY: cfg.pos[1],
      phase: i * 1.15,
      amp: 0.18 + (i % 3) * 0.08,
      rotSpeed: (i % 2 === 0 ? 1 : -1) * (0.04 + (i % 3) * 0.015),
    });
  }

  // 5. OPEN-AIR MEDIEVAL TIMBER PERGOLA, HANGING COPPER COOKWARE & IRON CANDLE CHANDELIER
  // (No walls or ceiling — frames the open-air sky tavern cleanly!)
  const pergolaGroup = new THREE.Group();
  const pillarGeo = track(new THREE.BoxGeometry(0.17, 2.95, 0.17));
  const pillarBaseGeo = track(new THREE.BoxGeometry(0.28, 0.22, 0.28));
  const braceGeo = track(new THREE.BoxGeometry(0.12, 0.56, 0.12));

  for (const side of [-1, 1] as const) {
    const px = side * 1.88;
    const pz = -1.78;
    const base = new THREE.Mesh(pillarBaseGeo, curbStoneMat);
    base.position.set(px, 0.11, pz);
    pergolaGroup.add(base);

    const pillar = new THREE.Mesh(pillarGeo, darkOakMat);
    pillar.position.set(px, 1.54, pz);
    pillar.castShadow = true;
    pergolaGroup.add(pillar);

    // Forged iron pillar strap
    const strap = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.06, 0.2)), ironMat);
    strap.position.set(px, 2.25, pz);
    pergolaGroup.add(strap);

    // Angled medieval timber knee brace
    const brace = new THREE.Mesh(braceGeo, darkOakMat);
    brace.position.set(px - side * 0.22, 2.62, pz);
    brace.rotation.z = side * 0.72;
    pergolaGroup.add(brace);
  }

  // Heavy Overhead Crossbeam
  const mainBeam = new THREE.Mesh(
    track(new THREE.BoxGeometry(4.35, 0.18, 0.22)),
    darkOakMat,
  );
  mainBeam.position.set(0, 2.94, -1.78);
  pergolaGroup.add(mainBeam);

  // Two Cantilever Rafters projecting forward to hold the Iron Candle Chandelier
  const rafterGeo = track(new THREE.BoxGeometry(0.14, 0.14, 1.45));
  for (const side of [-1, 1] as const) {
    const rafter = new THREE.Mesh(rafterGeo, darkOakMat);
    rafter.position.set(side * 0.95, 3.04, -1.32);
    pergolaGroup.add(rafter);
  }

  // Hanging Hammered Copper Skillets, Copper Pots & Braided Garlic along the overhead beam (like tavern.jpg!)
  const chainGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 5));
  const potPositions: Array<{ x: number; type: 'pan' | 'pot' | 'garlic' | 'herbs' }> = [
    { x: -1.42, type: 'pan' },
    { x: -1.04, type: 'garlic' },
    { x: -0.62, type: 'pot' },
    { x: 0.62, type: 'pot' },
    { x: 1.04, type: 'herbs' },
    { x: 1.42, type: 'pan' },
  ];
  const hangingItems: THREE.Group[] = [];
  for (let i = 0; i < potPositions.length; i++) {
    const item = potPositions[i];
    const hang = new THREE.Group();
    hang.position.set(item.x, 2.86, -1.78);

    const chain = new THREE.Mesh(chainGeo, ironMat);
    chain.position.y = -0.17;
    hang.add(chain);

    if (item.type === 'pan') {
      const panDish = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.14, 0.12, 0.036, 9)),
        copperMat,
      );
      panDish.rotation.x = Math.PI / 2;
      panDish.position.y = -0.44;
      hang.add(panDish);

      const handle = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.012, 0.014, 0.18, 6)),
        ironMat,
      );
      handle.position.y = -0.26;
      hang.add(handle);
    } else if (item.type === 'pot') {
      const potBody = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.11, 0.125, 0.16, 9)),
        copperMat,
      );
      potBody.position.y = -0.42;
      hang.add(potBody);

      const potRim = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.115, 0.012, 6, 9)),
        brassGoldMat,
      );
      potRim.rotation.x = Math.PI / 2;
      potRim.position.y = -0.34;
      hang.add(potRim);
    } else if (item.type === 'garlic') {
      // Braided garlic cloves hanging from twine (direct nod to tavern.jpg!)
      const bulbGeo = track(new THREE.IcosahedronGeometry(0.044, 0));
      for (let b = 0; b < 5; b++) {
        const bulb = new THREE.Mesh(bulbGeo, garlicMat);
        bulb.position.set((b % 2 === 0 ? -1 : 1) * 0.025, -0.28 - b * 0.068, 0.01);
        hang.add(bulb);
      }
    } else {
      // Hanging dried Astroneer mint & lavender herb bundle
      const sprigGeo = track(new THREE.ConeGeometry(0.045, 0.24, 5));
      for (let h = 0; h < 3; h++) {
        const sprig = new THREE.Mesh(sprigGeo, h === 1 ? violetCrystalMat : mintCrystalMat);
        sprig.rotation.x = Math.PI;
        sprig.position.set((h - 1) * 0.036, -0.38, (h % 2) * 0.02);
        hang.add(sprig);
      }
    }

    pergolaGroup.add(hang);
    hangingItems.push(hang);
  }

  // Heraldic Cobalt & Rose-Gold Medieval Tavern Pennants fluttering from the outer beams
  const pennants: THREE.Mesh[] = [];
  const pennantGeo = track(new THREE.ConeGeometry(0.14, 0.54, 4));
  for (const [side, mat] of [
    [-1, cobaltClothMat],
    [1, roseClothMat],
  ] as const) {
    const pennant = new THREE.Mesh(pennantGeo, mat);
    pennant.rotation.x = Math.PI;
    pennant.scale.set(1.2, 1, 0.16);
    pennant.position.set(side * 2.04, 2.58, -1.78);
    pergolaGroup.add(pennant);
    pennants.push(pennant);
  }
  group.add(pergolaGroup);

  // Wrought-Iron Medieval Wax-Candle Ring Chandelier overhead (Rewards looking UP!)
  const chandelier = new THREE.Group();
  chandelier.position.set(0, 2.74, -1.08);

  const chandRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.68, 0.032, 6, 12)),
    ironMat,
  );
  chandRing.rotation.x = Math.PI / 2;
  chandelier.add(chandRing);

  const chandBrassTrim = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.68, 0.012, 6, 12)),
    brassGoldMat,
  );
  chandBrassTrim.rotation.x = Math.PI / 2;
  chandBrassTrim.position.y = 0.028;
  chandelier.add(chandBrassTrim);

  // 4 chains converging up to a central iron crown
  const spokeChainGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.78, 5));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const sc = new THREE.Mesh(spokeChainGeo, ironMat);
    sc.position.set(Math.cos(a) * 0.34, 0.24, Math.sin(a) * 0.34);
    sc.rotation.z = Math.cos(a) * 0.76;
    sc.rotation.x = -Math.sin(a) * 0.76;
    chandelier.add(sc);
  }

  const candleFlames: THREE.Mesh[] = [];
  const candleStickGeo = track(new THREE.CylinderGeometry(0.028, 0.032, 0.14, 7));
  const candleDishGeo = track(new THREE.CylinderGeometry(0.056, 0.042, 0.018, 7));
  const candleFlameGeo = track(new THREE.ConeGeometry(0.022, 0.072, 5));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const cx = Math.cos(a) * 0.68;
    const cz = Math.sin(a) * 0.68;

    const dish = new THREE.Mesh(candleDishGeo, brassGoldMat);
    dish.position.set(cx, 0.032, cz);
    chandelier.add(dish);

    const wax = new THREE.Mesh(candleStickGeo, waxMat);
    wax.position.set(cx, 0.105, cz);
    chandelier.add(wax);

    const fl = new THREE.Mesh(candleFlameGeo, candleFlameMat);
    fl.position.set(cx, 0.205, cz);
    chandelier.add(fl);
    candleFlames.push(fl);
  }
  group.add(chandelier);

  // 6. BANDED OAK WINE BARRELS & TAVERN LANTERN POSTS (Directly from tavern.jpg!)
  const buildOakBarrel = (pos: THREE.Vector3, draped: boolean) => {
    const barrel = new THREE.Group();
    barrel.position.copy(pos);

    const staveBody = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.32, 0.29, 0.78, 10)),
      tavernTimberMat,
    );
    staveBody.position.y = 0.39;
    staveBody.castShadow = true;
    staveBody.receiveShadow = true;
    barrel.add(staveBody);

    const hoopGeo = track(new THREE.TorusGeometry(0.315, 0.015, 6, 10));
    for (const hy of [0.16, 0.42, 0.66]) {
      const hoop = new THREE.Mesh(hoopGeo, ironMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = hy;
      barrel.add(hoop);
    }

    if (draped) {
      // Cobalt-and-gold draped tavern cloth + flickering wax candle & clay jug (like tavern.jpg!)
      const clothTop = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.34, 0.36, 0.05, 8)),
        cobaltClothMat,
      );
      clothTop.position.y = 0.78;
      barrel.add(clothTop);

      const clothSkirt = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.35, 0.41, 0.28, 8, 1, true)),
        cobaltClothMat,
      );
      clothSkirt.position.y = 0.64;
      barrel.add(clothSkirt);

      const goldTrim = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.34, 0.012, 5, 8)),
        brassGoldMat,
      );
      goldTrim.rotation.x = Math.PI / 2;
      goldTrim.position.y = 0.79;
      barrel.add(goldTrim);

      const jug = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.055, 0.078, 0.2, 8)),
        terracottaMat,
      );
      jug.position.set(-0.08, 0.9, -0.04);
      barrel.add(jug);

      const bCandle = new THREE.Mesh(candleStickGeo, waxMat);
      bCandle.scale.setScalar(0.9);
      bCandle.position.set(0.11, 0.87, 0.07);
      barrel.add(bCandle);

      const bFlame = new THREE.Mesh(candleFlameGeo, candleFlameMat);
      bFlame.position.set(0.11, 0.96, 0.07);
      barrel.add(bFlame);
      candleFlames.push(bFlame);
    }

    group.add(barrel);
  };

  buildOakBarrel(new THREE.Vector3(-1.92, 0.02, -0.58), false);
  buildOakBarrel(new THREE.Vector3(1.88, 0.02, -0.42), true);

  // Wooden Medieval Lantern Posts framing the floating rock cliff perimeter
  const lanternPosts: Array<[number, number]> = [
    [-4.15, -1.65],
    [-1.45, -4.35],
    [1.65, -4.35],
    [4.45, -0.75],
  ];
  const postWoodGeo = track(new THREE.CylinderGeometry(0.045, 0.058, 1.38, 6));
  const lanternGlassGeo = track(new THREE.OctahedronGeometry(0.11, 0));
  const lanternOrbs: THREE.Mesh[] = [];
  for (const [lx, lz] of lanternPosts) {
    const post = new THREE.Group();
    post.position.set(lx, 0, lz);
    const pole = new THREE.Mesh(postWoodGeo, darkOakMat);
    pole.position.y = 0.69;
    post.add(pole);

    const cap = new THREE.Mesh(track(new THREE.ConeGeometry(0.16, 0.14, 6)), ironMat);
    cap.position.y = 1.54;
    post.add(cap);

    const orb = new THREE.Mesh(lanternGlassGeo, candleFlameMat);
    orb.position.y = 1.38;
    post.add(orb);
    lanternOrbs.push(orb);
    group.add(post);
  }

  // Arcane Astroneer-colored Crystal Clusters along outer cliff edge
  const crystalClusterPositions: Array<[number, number, number, number]> = [
    [-4.55, 0, -2.9, 1.05],
    [-4.15, 0, 2.35, 0.95],
    [4.75, 0, -2.75, 1.0],
    [0.2, 0, -4.75, 1.1],
    [-2.0, 0, 4.1, 0.9],
  ];
  const shardGeo = track(new THREE.OctahedronGeometry(0.26, 0));
  for (const [cx, cy, cz, scale] of crystalClusterPositions) {
    const cluster = new THREE.Group();
    cluster.position.set(cx, cy, cz);
    cluster.scale.setScalar(scale);

    const mainShard = new THREE.Mesh(shardGeo, mintCrystalMat);
    mainShard.scale.set(0.75, 1.85, 0.75);
    mainShard.position.set(0, 0.26, 0);
    mainShard.rotation.set(0.14, 0.4, -0.18);
    cluster.add(mainShard);

    const sideShard = new THREE.Mesh(shardGeo, violetCrystalMat);
    sideShard.scale.set(0.46, 1.05, 0.46);
    sideShard.position.set(-0.22, 0.16, -0.14);
    sideShard.rotation.set(0.2, -0.3, -0.35);
    cluster.add(sideShard);

    group.add(cluster);
  }

  // 7. FRIENDLY LOUNGING GREEN FANTASY TAVERN DRAKE (Direct homage to the iconic dragon-lizard in tavern.jpg!)
  const drakeGroup = new THREE.Group();
  drakeGroup.name = 'TavernMascotDrake';
  drakeGroup.position.set(0.05, 0.024, -3.05);
  drakeGroup.rotation.y = 0.38;

  const drakeGreenMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3ba874,
      roughness: 0.56,
      metalness: 0.08,
      flatShading: true,
    }),
  );
  const drakeBellyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa6e5b8,
      roughness: 0.62,
      metalness: 0.04,
      flatShading: true,
    }),
  );
  const drakeCrestMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x266b60,
      roughness: 0.48,
      metalness: 0.12,
      flatShading: true,
    }),
  );
  const drakeEyeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    }),
  );

  const drakeTorso = new THREE.Mesh(
    track(new THREE.IcosahedronGeometry(0.36, 1)),
    drakeGreenMat,
  );
  drakeTorso.scale.set(0.95, 0.72, 1.55);
  drakeTorso.position.set(0, 0.28, 0);
  drakeTorso.castShadow = true;
  drakeGroup.add(drakeTorso);

  const drakeBelly = new THREE.Mesh(
    track(new THREE.IcosahedronGeometry(0.29, 0)),
    drakeBellyMat,
  );
  drakeBelly.scale.set(0.92, 0.55, 1.38);
  drakeBelly.position.set(0, 0.18, 0.02);
  drakeGroup.add(drakeBelly);

  // Articulated Drake Head & Snout
  const drakeHeadGroup = new THREE.Group();
  drakeHeadGroup.position.set(0, 0.48, 0.52);

  const drakeNeck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.14, 0.21, 0.34, 7)),
    drakeGreenMat,
  );
  drakeNeck.rotation.x = 0.45;
  drakeNeck.position.set(0, -0.06, -0.08);
  drakeHeadGroup.add(drakeNeck);

  const drakeSkull = new THREE.Mesh(
    track(new THREE.IcosahedronGeometry(0.18, 0)),
    drakeGreenMat,
  );
  drakeSkull.scale.set(0.95, 0.82, 1.25);
  drakeSkull.position.set(0, 0.08, 0.08);
  drakeHeadGroup.add(drakeSkull);

  const drakeSnout = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.13, 0.28, 6)),
    drakeGreenMat,
  );
  drakeSnout.rotation.x = Math.PI * 0.52;
  drakeSnout.position.set(0, 0.05, 0.27);
  drakeHeadGroup.add(drakeSnout);

  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.032, 8, 6)), drakeEyeMat);
    eye.position.set(side * 0.11, 0.12, 0.19);
    drakeHeadGroup.add(eye);

    const horn = new THREE.Mesh(track(new THREE.ConeGeometry(0.03, 0.14, 5)), drakeCrestMat);
    horn.position.set(side * 0.09, 0.22, -0.01);
    horn.rotation.x = -0.65;
    horn.rotation.z = -side * 0.28;
    drakeHeadGroup.add(horn);
  }
  drakeGroup.add(drakeHeadGroup);

  // Dorsal spine ridges along the drake's back
  const spineGeo = track(new THREE.ConeGeometry(0.036, 0.12, 4));
  for (let s = 0; s < 5; s++) {
    const spine = new THREE.Mesh(spineGeo, drakeCrestMat);
    spine.position.set(0, 0.52 - s * 0.03, 0.22 - s * 0.18);
    spine.rotation.x = -0.35;
    drakeGroup.add(spine);
  }

  // 4 Sturdy Sprawled Drake Legs
  const legGeo = track(new THREE.CylinderGeometry(0.085, 0.07, 0.3, 6));
  const clawGeo = track(new THREE.BoxGeometry(0.14, 0.06, 0.18));
  for (const [lx, lz] of [
    [-0.32, 0.34],
    [0.32, 0.34],
    [-0.34, -0.32],
    [0.34, -0.32],
  ] as const) {
    const leg = new THREE.Mesh(legGeo, drakeGreenMat);
    leg.position.set(lx, 0.15, lz);
    leg.rotation.z = lx > 0 ? -0.32 : 0.32;
    drakeGroup.add(leg);

    const paw = new THREE.Mesh(clawGeo, drakeCrestMat);
    paw.position.set(lx * 1.15, 0.03, lz + 0.05);
    drakeGroup.add(paw);
  }

  // Animated Tail
  const drakeTailGroup = new THREE.Group();
  drakeTailGroup.position.set(0, 0.18, -0.52);
  const tailSegA = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.16, 0.68, 6)),
    drakeGreenMat,
  );
  tailSegA.rotation.x = -Math.PI * 0.5;
  tailSegA.position.set(0, -0.02, -0.32);
  drakeTailGroup.add(tailSegA);
  drakeGroup.add(drakeTailGroup);
  group.add(drakeGroup);

  // 8. HERO CENTERPIECE: MEDIEVAL CARVED STONE & OAK HEARTH COOKTOP COUNTER
  // Exact same anchor (0, 0, -1.05) and top slab surface strictly at y = 0.92m!
  const cooktopGroup = new THREE.Group();
  cooktopGroup.name = 'MedievalHearthCooktop';
  cooktopGroup.position.set(0, 0, -1.05);

  const islandShadow = new THREE.Mesh(track(new THREE.PlaneGeometry(3.48, 1.7)), shadowMat);
  islandShadow.rotation.x = -Math.PI / 2;
  islandShadow.position.y = 0.048;
  cooktopGroup.add(islandShadow);

  // Carved Medieval Stone Left & Right Hearth Piers
  const pierGeo = track(new THREE.BoxGeometry(0.66, 0.8, 1.08));
  const leftPier = new THREE.Mesh(pierGeo, carvedStoneMat);
  leftPier.position.set(-1.06, 0.42, 0);
  leftPier.castShadow = true;
  leftPier.receiveShadow = true;
  cooktopGroup.add(leftPier);

  const rightPier = new THREE.Mesh(pierGeo, carvedStoneMat);
  rightPier.position.set(1.06, 0.42, 0);
  rightPier.castShadow = true;
  rightPier.receiveShadow = true;
  cooktopGroup.add(rightPier);

  // Chunky Oak Timber Framing & Forged Brass Brackets on both Piers
  const trimPostGeo = track(new THREE.BoxGeometry(0.1, 0.82, 0.1));
  for (const px of [-1.36, -0.76, 0.76, 1.36]) {
    for (const pz of [-0.51, 0.51]) {
      const post = new THREE.Mesh(trimPostGeo, darkOakMat);
      post.position.set(px, 0.42, pz);
      cooktopGroup.add(post);
    }
  }

  // Carved Stone Plinth Footings along the bottom of both piers
  const footingGeo = track(new THREE.BoxGeometry(0.74, 0.1, 1.16));
  const leftFooting = new THREE.Mesh(footingGeo, curbStoneMat);
  leftFooting.position.set(-1.06, 0.06, 0);
  cooktopGroup.add(leftFooting);

  const rightFooting = new THREE.Mesh(footingGeo, curbStoneMat);
  rightFooting.position.set(1.06, 0.06, 0);
  cooktopGroup.add(rightFooting);

  // Recessed Stone Hearth Backwall
  const hearthBack = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.52, 0.78, 0.16)),
    carvedStoneMat,
  );
  hearthBack.position.set(0, 0.42, -0.44);
  cooktopGroup.add(hearthBack);

  // Heavy Carved Stone Cooktop Slab (Top surface strictly at y = 0.92m!)
  const slabGeo = track(new THREE.BoxGeometry(2.96, 0.1, 1.22));
  const slab = new THREE.Mesh(slabGeo, cooktopSlabMat);
  slab.position.set(0, 0.87, 0);
  slab.castShadow = true;
  slab.receiveShadow = true;
  cooktopGroup.add(slab);

  // Warm Timber Edge Molding & Forged Brass Corner Studs around the front of the cooktop
  const frontRail = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.98, 0.045, 0.036)),
    darkOakMat,
  );
  frontRail.position.set(0, 0.885, 0.618);
  cooktopGroup.add(frontRail);

  const brassStrip = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.86, 0.014, 0.042)),
    brassGoldMat,
  );
  brassStrip.position.set(0, 0.885, 0.622);
  cooktopGroup.add(brassStrip);

  // Authentic Medieval Open Wood-Fire Hearth underneath the cooktop (Visible when looking DOWN!)
  const hearthStoneBase = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.42, 0.1, 0.92)),
    curbStoneMat,
  );
  hearthStoneBase.position.set(0, 0.06, 0.0);
  cooktopGroup.add(hearthStoneBase);

  // Split Firewood Logs stacked over glowing embers
  const logGeo = track(new THREE.CylinderGeometry(0.055, 0.062, 0.56, 7));
  for (const [lx, ly, lz, ry, rz] of [
    [-0.14, 0.16, 0.05, 0.25, Math.PI / 2],
    [0.14, 0.16, -0.04, -0.32, Math.PI / 2],
    [0.0, 0.22, 0.01, 0.05, Math.PI / 2 + 0.14],
  ] as const) {
    const log = new THREE.Mesh(logGeo, darkOakMat);
    log.position.set(lx, ly, lz);
    log.rotation.set(0, ry, rz);
    cooktopGroup.add(log);
  }

  const emberBed = new THREE.Mesh(track(new THREE.IcosahedronGeometry(0.28, 0)), emberMat);
  emberBed.scale.set(1.45, 0.45, 0.95);
  emberBed.position.set(0, 0.17, 0.0);
  cooktopGroup.add(emberBed);

  // Faceted Hearth Fire Flames under the cauldron
  const hearthFlames: THREE.Mesh[] = [];
  const hearthFlameGeo = track(new THREE.ConeGeometry(0.088, 0.3, 5));
  for (let i = 0; i < 5; i++) {
    const hf = new THREE.Mesh(hearthFlameGeo, flameMat);
    hf.position.set((i - 2) * 0.12, 0.35, i % 2 === 0 ? 0.03 : -0.04);
    cooktopGroup.add(hf);
    hearthFlames.push(hf);
  }

  // Wrought-Iron Hearth Grate Bars across the fire bay
  const grateBarGeo = track(new THREE.CylinderGeometry(0.013, 0.013, 0.62, 6));
  for (let i = -2; i <= 2; i++) {
    const bar = new THREE.Mesh(grateBarGeo, ironMat);
    bar.position.set(i * 0.2, 0.42, 0.38);
    cooktopGroup.add(bar);
  }

  // 9. Living Purple Cauldron Monster perched on the Medieval Hearth Slab
  const cauldronMonster = new CauldronMonster();
  cauldronMonster.group.position.set(0, 0.92, -0.11);
  cooktopGroup.add(cauldronMonster.group);

  // 10. Carved Oak & Brass Tavern Serving Pass Board & Forged Brass Service Bell ("Hands!")
  const passGroup = new THREE.Group();
  passGroup.position.set(1.06, 0.92, -0.34);

  const passBoard = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.21, 0.228, 0.026, 10)),
    tavernTimberMat,
  );
  passBoard.position.y = 0.013;
  passGroup.add(passBoard);

  const passRim = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.206, 0.012, 6, 10)),
    brassGoldMat,
  );
  passRim.rotation.x = Math.PI / 2;
  passRim.position.y = 0.026;
  passGroup.add(passRim);

  // Forged Brass Tavern Service Bell beside the pass ("Hands!")
  const bellBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.048, 0.056, 0.016, 10)),
    ironMat,
  );
  bellBase.position.set(0.28, 0.008, 0.31);
  passGroup.add(bellBase);

  const bellDome = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.043, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)),
    brassGoldMat,
  );
  bellDome.position.set(0.28, 0.016, 0.31);
  passGroup.add(bellDome);

  const bellButton = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.012, 0.012, 0.014, 8)),
    copperMat,
  );
  bellButton.position.set(0.28, 0.058, 0.31);
  passGroup.add(bellButton);

  cooktopGroup.add(passGroup);
  group.add(cooktopGroup);

  const cauldronWorldPos = new THREE.Vector3(0, 1.21, -1.16);
  const servingPassPos = new THREE.Vector3(1.06, 0.948, -1.39);
  const waiterStopPos = new THREE.Vector3(1.62, 0, -1.18);
  const waiterSpawnPos = new THREE.Vector3(2.95, 0, -1.45);

  return {
    group,
    cauldronMonster,
    cauldronWorldPos,
    servingPassPos,
    waiterStopPos,
    waiterSpawnPos,
    update: (dt, elapsed, state) => {
      // Gentle medieval iron chandelier sway & warm candle flicker
      chandelier.rotation.z = Math.sin(elapsed * 0.75) * 0.025;
      chandelier.rotation.y = Math.sin(elapsed * 0.4) * 0.04;
      for (let i = 0; i < candleFlames.length; i++) {
        const cf = candleFlames[i];
        cf.scale.y = 0.88 + Math.sin(elapsed * 12.5 + i * 1.9) * 0.22;
        cf.scale.x = 0.92 + Math.cos(elapsed * 9.3 + i) * 0.12;
      }

      // Subtle sky-breeze sway on hanging copper cookware & heraldic tavern pennants
      for (let i = 0; i < hangingItems.length; i++) {
        hangingItems[i].rotation.z = Math.sin(elapsed * 1.3 + i * 0.9) * 0.045;
      }
      for (let i = 0; i < pennants.length; i++) {
        pennants[i].rotation.z = Math.sin(elapsed * 2.4 + i * 1.4) * 0.1;
      }

      // Warm glow pulse on cliff-edge tavern lanterns
      for (let i = 0; i < lanternOrbs.length; i++) {
        lanternOrbs[i].rotation.y = elapsed * 0.8 + i;
      }

      // Friendly Tavern Drake idle breathing, curious head look & gentle tail sway
      drakeTorso.scale.y = 0.72 + Math.sin(elapsed * 2.1) * 0.032;
      drakeHeadGroup.rotation.y = Math.sin(elapsed * 0.85) * 0.24;
      drakeHeadGroup.rotation.x = Math.sin(elapsed * 1.3) * 0.07;
      drakeTailGroup.rotation.y = Math.sin(elapsed * 1.65) * 0.22;

      // Gentle orbiting drift of satellite floating rock islands
      for (const rock of driftingRocks) {
        rock.group.position.y = rock.baseY + Math.sin(elapsed * 0.65 + rock.phase) * rock.amp;
        rock.group.rotation.y += dt * rock.rotSpeed;
      }

      // Slow celestial moon spin
      ringedMoon.rotation.y = elapsed * 0.04;
      peachMoon.rotation.y = -elapsed * 0.06;

      // Wood-fire hearth flame intensity scales with cauldron heat level
      const heatBoost =
        state.heatLevel === 'dragonfire' ? 1.85 : state.heatLevel === 'simmer' ? 1.35 : 0.95;
      emberMat.emissiveIntensity = 1.05 + heatBoost * 0.6 + Math.sin(elapsed * 6.5) * 0.22;
      for (let i = 0; i < hearthFlames.length; i++) {
        const hf = hearthFlames[i];
        hf.scale.y = heatBoost * (0.85 + Math.sin(elapsed * 11 + i * 2.1) * 0.25);
        hf.scale.x = 0.9 + Math.cos(elapsed * 8 + i) * 0.15;
      }

      // Animate the living Purple Cauldron Monster
      cauldronMonster.update(dt, elapsed, state);
    },
    dispose: () => {
      cauldronMonster.dispose();
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
