import * as THREE from 'three';

export interface PatronDeliverySpot {
  /** World XZ position right next to the seated patron's dining table where Palmo hovers to serve */
  standPos: THREE.Vector3;
  /** World point on the dining table (or patron's eyes) Palmo faces while placing the dish */
  tableLookPos: THREE.Vector3;
  /** World point directly on top of the wooden dining table where the 3D plated dish lands */
  platePos: THREE.Vector3;
}

interface CustomerSpec {
  name: string;
  title: string;
  tunicColor: number;
  cloakColor: number;
  accentColor: number;
  skinColor: number;
  hairColor: number;
  headgear: 'circlet' | 'beard' | 'hood' | 'beret';
  seatPos: THREE.Vector3;
  tableCenter: THREE.Vector3;
  platePos: THREE.Vector3;
  standPos: THREE.Vector3;
  phase: number;
}

interface PlacedTableDish {
  mesh: THREE.Group;
  patronName: string;
  age: number;
  maxAge: number;
  baseY: number;
}

interface CustomerActor {
  spec: CustomerSpec;
  root: THREE.Group;
  upperBodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  beaconGroup: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  badgeMesh: THREE.Mesh;
  badgeTex: THREE.CanvasTexture;
  badgeCtx: CanvasRenderingContext2D;
  badgeCanvas: HTMLCanvasElement;
  lastBadgeState: string;
  celebrateTimer: number;
}

/**
 * Medieval Fantasy Tavern Patrons SEATED on wooden stools around wooden dining tables,
 * styled in the vibrant faceted Astroneer color palette!
 *
 * Includes:
 *  - Right Round Oak Feast Table (candles, clay pitcher, wooden tankards, bread loaf, goblets)
 *    with Lady Isolde & Sir Aldric seated on wooden tavern stools.
 *  - Left Square Cloth-Draped Tavern Table (cobalt & gold tablecloth, candle, wine jug, mugs)
 *    with Sage Orin & Bard Lyra seated on wooden tavern stools.
 *  - Real 3D food placement: when Palmo flies up to a seated patron's table after "Hands!",
 *    placeServedDishOnTable() sets the actual 3D plated dish onto their wooden table while
 *    the seated patron cheers!
 */
export class CustomerNPCManager {
  readonly group = new THREE.Group();

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly customers: CustomerActor[] = [];
  private readonly tableCandleFlames: THREE.Mesh[] = [];
  private readonly placedDishes: PlacedTableDish[] = [];
  private activePatronName = 'Lady Isolde';

  constructor() {
    this.group.name = 'MedievalTavernPatrons';

    const oakWoodMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x87524c,
        roughness: 0.74,
        metalness: 0.05,
        flatShading: true,
      }),
    );
    const darkOakMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x5c3642,
        roughness: 0.8,
        metalness: 0.05,
        flatShading: true,
      }),
    );
    const cobaltClothMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x4361dc,
        roughness: 0.72,
        metalness: 0.04,
        flatShading: true,
        side: THREE.DoubleSide,
      }),
    );
    const goldTrimMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf7c948,
        emissive: 0xd97706,
        emissiveIntensity: 0.2,
        roughness: 0.34,
        metalness: 0.55,
        flatShading: true,
      }),
    );
    const terracottaMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xd96b52,
        roughness: 0.62,
        metalness: 0.05,
        flatShading: true,
      }),
    );
    const breadMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xe3a857,
        roughness: 0.82,
        metalness: 0.02,
        flatShading: true,
      }),
    );
    const waxMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfff3d6,
        roughness: 0.55,
        flatShading: true,
      }),
    );
    const flameMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffeb85,
        emissive: 0xff9f1c,
        emissiveIntensity: 2.2,
        roughness: 0.16,
        flatShading: true,
      }),
    );
    const leatherMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x4b2f3c,
        roughness: 0.76,
        metalness: 0.08,
        flatShading: true,
      }),
    );
    const eyeMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x1a1426,
      }),
    );

    // 1. Right Medieval Round Oak Feast Table (like the foreground table in tavern.jpg!)
    const rightTablePos = new THREE.Vector3(2.62, 0.024, -1.92);
    this.buildRoundFeastTable(rightTablePos, {
      oakWoodMat,
      darkOakMat,
      goldTrimMat,
      terracottaMat,
      breadMat,
      waxMat,
      flameMat,
    });

    // 2. Left Square Cloth-Draped Tavern Table (like the mid-left cobalt cloth table in tavern.jpg!)
    const leftTablePos = new THREE.Vector3(-2.55, 0.024, -2.18);
    this.buildSquareClothTable(leftTablePos, {
      oakWoodMat,
      darkOakMat,
      cobaltClothMat,
      goldTrimMat,
      terracottaMat,
      waxMat,
      flameMat,
    });

    // Extra empty tavern stools around the tables so the dining hall feels bustling & inviting
    this.buildWoodenStool(new THREE.Vector3(2.14, 0.024, -1.28), oakWoodMat, darkOakMat);
    this.buildWoodenStool(new THREE.Vector3(-1.92, 0.024, -1.78), oakWoodMat, darkOakMat);

    // 3. Four Seated Medieval Fantasy Tavern Patrons in Astroneer Colors
    const specs: CustomerSpec[] = [
      {
        name: 'Lady Isolde',
        title: 'Knight-Captain',
        tunicColor: 0x4361dc,
        cloakColor: 0xe85a6f,
        accentColor: 0xf7c948,
        skinColor: 0xf4c7a5,
        hairColor: 0x5c3046,
        headgear: 'circlet',
        seatPos: new THREE.Vector3(2.55, 0.024, -2.72),
        tableCenter: rightTablePos.clone(),
        platePos: new THREE.Vector3(2.58, 0.808, -2.28),
        standPos: new THREE.Vector3(1.86, 0, -2.42),
        phase: 0.0,
      },
      {
        name: 'Sir Aldric',
        title: 'Guild Champion',
        tunicColor: 0xe05a52,
        cloakColor: 0x3ba874,
        accentColor: 0xf7c948,
        skinColor: 0xe6b18a,
        hairColor: 0x4a2e38,
        headgear: 'beard',
        seatPos: new THREE.Vector3(3.38, 0.024, -1.78),
        tableCenter: rightTablePos.clone(),
        platePos: new THREE.Vector3(2.96, 0.808, -1.86),
        standPos: new THREE.Vector3(2.42, 0, -1.06),
        phase: 1.7,
      },
      {
        name: 'Sage Orin',
        title: 'Arcane Herbalist',
        tunicColor: 0x2ec4b6,
        cloakColor: 0x6b4292,
        accentColor: 0xf7c948,
        skinColor: 0xefd0b4,
        hairColor: 0xe8e2f0,
        headgear: 'hood',
        seatPos: new THREE.Vector3(-3.26, 0.024, -2.02),
        tableCenter: leftTablePos.clone(),
        platePos: new THREE.Vector3(-2.86, 0.808, -2.1),
        standPos: new THREE.Vector3(-2.18, 0, -1.32),
        phase: 3.1,
      },
      {
        name: 'Bard Lyra',
        title: 'Starlight Minstrel',
        tunicColor: 0x9b5de5,
        cloakColor: 0x4dd9a5,
        accentColor: 0xf7c948,
        skinColor: 0xf2bfa0,
        hairColor: 0xd97d54,
        headgear: 'beret',
        seatPos: new THREE.Vector3(-2.42, 0.024, -2.92),
        tableCenter: leftTablePos.clone(),
        platePos: new THREE.Vector3(-2.48, 0.808, -2.48),
        standPos: new THREE.Vector3(-1.78, 0, -2.56),
        phase: 4.5,
      },
    ];

    for (const spec of specs) {
      this.buildWoodenStool(spec.seatPos, oakWoodMat, darkOakMat);
      const actor = this.buildSeatedPatron(spec, {
        leatherMat,
        eyeMat,
        goldTrimMat,
      });
      this.customers.push(actor);
      this.group.add(actor.root);
    }

    this.setActivePatron(this.activePatronName);
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  private buildWoodenStool(
    pos: THREE.Vector3,
    seatMat: THREE.MeshStandardMaterial,
    legMat: THREE.MeshStandardMaterial,
  ): void {
    const stool = new THREE.Group();
    stool.position.copy(pos);

    const seat = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.185, 0.175, 0.048, 8)),
      seatMat,
    );
    seat.position.y = 0.456;
    seat.castShadow = true;
    seat.receiveShadow = true;
    stool.add(seat);

    const legGeo = this.track(new THREE.CylinderGeometry(0.026, 0.022, 0.46, 5));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.3;
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(Math.cos(a) * 0.125, 0.225, Math.sin(a) * 0.125);
      leg.rotation.z = -Math.cos(a) * 0.14;
      leg.rotation.x = Math.sin(a) * 0.14;
      stool.add(leg);
    }

    const rung = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.12, 0.012, 5, 8)),
      legMat,
    );
    rung.rotation.x = Math.PI / 2;
    rung.position.y = 0.16;
    stool.add(rung);

    this.group.add(stool);
  }

  private buildRoundFeastTable(
    pos: THREE.Vector3,
    mats: {
      oakWoodMat: THREE.MeshStandardMaterial;
      darkOakMat: THREE.MeshStandardMaterial;
      goldTrimMat: THREE.MeshStandardMaterial;
      terracottaMat: THREE.MeshStandardMaterial;
      breadMat: THREE.MeshStandardMaterial;
      waxMat: THREE.MeshStandardMaterial;
      flameMat: THREE.MeshStandardMaterial;
    },
  ): void {
    const table = new THREE.Group();
    table.position.copy(pos);

    // Cross-foot medieval oak base
    const footGeo = this.track(new THREE.BoxGeometry(0.76, 0.08, 0.12));
    const footA = new THREE.Mesh(footGeo, mats.darkOakMat);
    footA.position.y = 0.04;
    const footB = new THREE.Mesh(footGeo, mats.darkOakMat);
    footB.position.y = 0.04;
    footB.rotation.y = Math.PI / 2;
    table.add(footA, footB);

    const pedestal = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.11, 0.14, 0.68, 7)),
      mats.darkOakMat,
    );
    pedestal.position.y = 0.4;
    pedestal.castShadow = true;
    table.add(pedestal);

    // Thick Round Oak Feast Tabletop (top surface strictly at local y = 0.78 -> world 0.804)
    const tabletop = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.62, 0.6, 0.064, 12)),
      mats.oakWoodMat,
    );
    tabletop.position.y = 0.748;
    tabletop.castShadow = true;
    tabletop.receiveShadow = true;
    table.add(tabletop);

    const rim = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.612, 0.012, 5, 12)),
      mats.goldTrimMat,
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.752;
    table.add(rim);

    // Centerpiece Tavern Props (kept tight around center so patron platePos stays unobstructed!)
    const pitcher = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.05, 0.078, 0.21, 8)),
      mats.terracottaMat,
    );
    pitcher.position.set(-0.08, 0.885, -0.04);
    table.add(pitcher);

    const breadBoard = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.22, 0.016, 0.15)),
      mats.darkOakMat,
    );
    breadBoard.position.set(-0.18, 0.788, 0.2);
    breadBoard.rotation.y = 0.25;
    table.add(breadBoard);

    const breadLoaf = new THREE.Mesh(
      this.track(new THREE.IcosahedronGeometry(0.075, 0)),
      mats.breadMat,
    );
    breadLoaf.scale.set(1.25, 0.72, 0.9);
    breadLoaf.position.set(-0.18, 0.825, 0.2);
    table.add(breadLoaf);

    // Wooden tankards & brass goblet
    const mugGeo = this.track(new THREE.CylinderGeometry(0.036, 0.042, 0.1, 7));
    const mugA = new THREE.Mesh(mugGeo, mats.darkOakMat);
    mugA.position.set(0.14, 0.83, 0.24);
    const goblet = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.036, 0.022, 0.11, 7)),
      mats.goldTrimMat,
    );
    goblet.position.set(0.12, 0.835, -0.14);
    table.add(mugA, goblet);

    // Warm Flickering Wax Pillar Candle in Center
    const candleDish = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.056, 0.046, 0.016, 7)),
      mats.goldTrimMat,
    );
    candleDish.position.set(0.05, 0.788, 0.04);
    const candle = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.028, 0.032, 0.13, 7)),
      mats.waxMat,
    );
    candle.position.set(0.05, 0.858, 0.04);
    const flame = new THREE.Mesh(
      this.track(new THREE.ConeGeometry(0.02, 0.068, 5)),
      mats.flameMat,
    );
    flame.position.set(0.05, 0.955, 0.04);
    table.add(candleDish, candle, flame);
    this.tableCandleFlames.push(flame);

    this.group.add(table);
  }

  private buildSquareClothTable(
    pos: THREE.Vector3,
    mats: {
      oakWoodMat: THREE.MeshStandardMaterial;
      darkOakMat: THREE.MeshStandardMaterial;
      cobaltClothMat: THREE.MeshStandardMaterial;
      goldTrimMat: THREE.MeshStandardMaterial;
      terracottaMat: THREE.MeshStandardMaterial;
      waxMat: THREE.MeshStandardMaterial;
      flameMat: THREE.MeshStandardMaterial;
    },
  ): void {
    const table = new THREE.Group();
    table.position.copy(pos);

    // 4 Sturdy Square Oak Legs
    const legGeo = this.track(new THREE.BoxGeometry(0.08, 0.74, 0.08));
    for (const [lx, lz] of [
      [-0.38, -0.38],
      [0.38, -0.38],
      [-0.38, 0.38],
      [0.38, 0.38],
    ] as const) {
      const leg = new THREE.Mesh(legGeo, mats.darkOakMat);
      leg.position.set(lx, 0.37, lz);
      leg.castShadow = true;
      table.add(leg);
    }

    // Square Oak Tabletop (local top y = 0.78 -> world 0.804)
    const top = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.96, 0.064, 0.96)),
      mats.oakWoodMat,
    );
    top.position.y = 0.748;
    top.castShadow = true;
    top.receiveShadow = true;
    table.add(top);

    // Draped Diamond-Oriented Cobalt & Gold Medieval Tablecloth (iconic detail from tavern.jpg!)
    const clothTop = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.76, 0.012, 0.76)),
      mats.cobaltClothMat,
    );
    clothTop.position.y = 0.782;
    clothTop.rotation.y = Math.PI / 4;
    table.add(clothTop);

    // 4 hanging triangular cloth corner drapes
    const drapeGeo = this.track(new THREE.ConeGeometry(0.24, 0.34, 4));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const drape = new THREE.Mesh(drapeGeo, mats.cobaltClothMat);
      drape.rotation.x = Math.PI;
      drape.scale.set(1.0, 1.0, 0.18);
      drape.position.set(Math.sin(a) * 0.49, 0.62, Math.cos(a) * 0.49);
      drape.rotation.y = a;
      table.add(drape);
    }

    // Gold embroidered border square on top of the cloth
    const clothBorder = new THREE.Mesh(
      this.track(new THREE.RingGeometry(0.32, 0.36, 4)),
      mats.goldTrimMat,
    );
    clothBorder.rotation.x = -Math.PI / 2;
    clothBorder.position.y = 0.79;
    table.add(clothBorder);

    // Table Props (center carafe, candle, tankard)
    const carafe = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.044, 0.072, 0.19, 8)),
      mats.terracottaMat,
    );
    carafe.position.set(0.14, 0.88, 0.12);
    table.add(carafe);

    const tankard = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.036, 0.042, 0.095, 7)),
      mats.darkOakMat,
    );
    tankard.position.set(-0.08, 0.832, 0.24);
    table.add(tankard);

    const candle = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.026, 0.03, 0.125, 7)),
      mats.waxMat,
    );
    candle.position.set(0.04, 0.848, -0.02);
    const flame = new THREE.Mesh(
      this.track(new THREE.ConeGeometry(0.02, 0.066, 5)),
      mats.flameMat,
    );
    flame.position.set(0.04, 0.945, -0.02);
    table.add(candle, flame);
    this.tableCandleFlames.push(flame);

    this.group.add(table);
  }

  private buildSeatedPatron(
    spec: CustomerSpec,
    shared: {
      leatherMat: THREE.MeshStandardMaterial;
      eyeMat: THREE.MeshBasicMaterial;
      goldTrimMat: THREE.MeshStandardMaterial;
    },
  ): CustomerActor {
    const root = new THREE.Group();
    root.name = `SeatedPatron: ${spec.name}`;
    root.position.copy(spec.seatPos);
    // Face squarely toward the dining table center!
    root.lookAt(spec.tableCenter.x, spec.seatPos.y, spec.tableCenter.z);

    const tunicMat = this.track(
      new THREE.MeshStandardMaterial({
        color: spec.tunicColor,
        roughness: 0.62,
        metalness: 0.08,
        flatShading: true,
      }),
    );
    const cloakMat = this.track(
      new THREE.MeshStandardMaterial({
        color: spec.cloakColor,
        roughness: 0.68,
        metalness: 0.06,
        flatShading: true,
      }),
    );
    const accentMat = this.track(
      new THREE.MeshStandardMaterial({
        color: spec.accentColor,
        roughness: 0.36,
        metalness: 0.38,
        flatShading: true,
      }),
    );
    const skinMat = this.track(
      new THREE.MeshStandardMaterial({
        color: spec.skinColor,
        roughness: 0.66,
        metalness: 0.02,
        flatShading: true,
      }),
    );
    const hairMat = this.track(
      new THREE.MeshStandardMaterial({
        color: spec.hairColor,
        roughness: 0.78,
        metalness: 0.04,
        flatShading: true,
      }),
    );

    // --- SEATED LOWER BODY (Hips on stool y=0.50, Thighs forward +Z, Shins vertical to floor) ---
    const hips = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.32, 0.14, 0.24)),
      tunicMat,
    );
    hips.position.set(0, 0.53, 0.02);
    hips.castShadow = true;
    root.add(hips);

    const thighGeo = this.track(new THREE.CylinderGeometry(0.066, 0.058, 0.32, 6));
    const shinGeo = this.track(new THREE.CylinderGeometry(0.056, 0.048, 0.4, 6));
    const bootGeo = this.track(new THREE.BoxGeometry(0.11, 0.09, 0.19));

    for (const side of [-1, 1] as const) {
      const thigh = new THREE.Mesh(thighGeo, shared.leatherMat);
      thigh.rotation.x = Math.PI / 2;
      thigh.position.set(side * 0.1, 0.51, 0.18);
      root.add(thigh);

      const shin = new THREE.Mesh(shinGeo, shared.leatherMat);
      shin.position.set(side * 0.1, 0.28, 0.31);
      root.add(shin);

      const boot = new THREE.Mesh(bootGeo, shared.leatherMat);
      boot.position.set(side * 0.1, 0.05, 0.35);
      root.add(boot);
    }

    // --- SEATED UPPER BODY (Breathes, leans happily toward food, cheers!) ---
    const upperBodyGroup = new THREE.Group();
    upperBodyGroup.position.set(0, 0.56, 0);
    root.add(upperBodyGroup);

    // Medieval Tunic Torso + Leather Belt + Gold Buckle
    const torso = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.185, 0.16, 0.48, 7)),
      tunicMat,
    );
    torso.position.y = 0.25;
    torso.castShadow = true;
    upperBodyGroup.add(torso);

    const belt = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.172, 0.172, 0.065, 7)),
      shared.leatherMat,
    );
    belt.position.y = 0.09;
    upperBodyGroup.add(belt);

    const buckle = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.065, 0.058, 0.04)),
      accentMat,
    );
    buckle.position.set(0, 0.09, 0.165);
    upperBodyGroup.add(buckle);

    // Medieval Cloak Shoulder Mantle & Flowing Back Cape
    const mantle = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.16, 0.25, 0.16, 8)),
      cloakMat,
    );
    mantle.position.y = 0.45;
    upperBodyGroup.add(mantle);

    const cape = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.36, 0.44, 0.05)),
      cloakMat,
    );
    cape.position.set(0, 0.22, -0.18);
    cape.rotation.x = 0.18;
    upperBodyGroup.add(cape);

    // --- ARTICULATED ARMS (Rested naturally toward the dining table, raised to wave/cheer!) ---
    const upperArmGeo = this.track(new THREE.CylinderGeometry(0.052, 0.046, 0.32, 6));
    const handGeo = this.track(new THREE.IcosahedronGeometry(0.052, 0));

    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.22, 0.44, 0.02);
    const leftArm = new THREE.Mesh(upperArmGeo, tunicMat);
    leftArm.position.y = -0.15;
    leftArmPivot.add(leftArm);
    const leftHand = new THREE.Mesh(handGeo, skinMat);
    leftHand.position.y = -0.32;
    leftArmPivot.add(leftHand);
    upperBodyGroup.add(leftArmPivot);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.22, 0.44, 0.02);
    const rightArm = new THREE.Mesh(upperArmGeo, tunicMat);
    rightArm.position.y = -0.15;
    rightArmPivot.add(rightArm);
    const rightHand = new THREE.Mesh(handGeo, skinMat);
    rightHand.position.y = -0.32;
    rightArmPivot.add(rightHand);
    upperBodyGroup.add(rightArmPivot);

    // --- FANTASY MEDIEVAL HEAD, HAIR & HEADGEAR ---
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.66, 0.02);

    const head = new THREE.Mesh(
      this.track(new THREE.IcosahedronGeometry(0.155, 1)),
      skinMat,
    );
    head.castShadow = true;
    headGroup.add(head);

    // Expressive dark faceted eyes
    const eyeGeo = this.track(new THREE.SphereGeometry(0.02, 6, 6));
    for (const side of [-1, 1] as const) {
      const eye = new THREE.Mesh(eyeGeo, shared.eyeMat);
      eye.position.set(side * 0.055, 0.015, 0.142);
      headGroup.add(eye);
    }

    // Hair cap + distinctive medieval headgear
    const hairCap = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.166, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58)),
      hairMat,
    );
    hairCap.position.y = 0.02;
    hairCap.rotation.x = -0.18;
    headGroup.add(hairCap);

    if (spec.headgear === 'circlet') {
      const circlet = new THREE.Mesh(
        this.track(new THREE.TorusGeometry(0.156, 0.014, 5, 10)),
        shared.goldTrimMat,
      );
      circlet.rotation.x = Math.PI / 2;
      circlet.position.y = 0.065;
      headGroup.add(circlet);

      const bun = new THREE.Mesh(
        this.track(new THREE.IcosahedronGeometry(0.075, 0)),
        hairMat,
      );
      bun.position.set(0, 0.04, -0.16);
      headGroup.add(bun);
    } else if (spec.headgear === 'beard') {
      const beard = new THREE.Mesh(
        this.track(new THREE.ConeGeometry(0.115, 0.19, 6)),
        hairMat,
      );
      beard.rotation.x = Math.PI;
      beard.position.set(0, -0.12, 0.09);
      headGroup.add(beard);
    } else if (spec.headgear === 'hood') {
      const hood = new THREE.Mesh(
        this.track(new THREE.ConeGeometry(0.21, 0.34, 7)),
        cloakMat,
      );
      hood.position.set(0, 0.14, -0.04);
      hood.rotation.x = -0.35;
      headGroup.add(hood);
    } else if (spec.headgear === 'beret') {
      const beret = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.18, 0.15, 0.08, 8)),
        cloakMat,
      );
      beret.position.set(0.02, 0.14, -0.01);
      beret.rotation.z = -0.18;
      headGroup.add(beret);

      const feather = new THREE.Mesh(
        this.track(new THREE.ConeGeometry(0.032, 0.22, 4)),
        accentMat,
      );
      feather.position.set(0.14, 0.22, 0.02);
      feather.rotation.z = -0.58;
      headGroup.add(feather);
    }

    upperBodyGroup.add(headGroup);

    // --- FLOATING ORDER BEACON & MEDIEVAL NAME BANNER ABOVE SEATED PATRON ---
    const beaconGroup = new THREE.Group();
    beaconGroup.position.set(0, 1.56, 0);

    const beaconMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf7c948,
        emissive: 0xf7c948,
        emissiveIntensity: 1.4,
        roughness: 0.2,
        flatShading: true,
      }),
    );
    const diamond = new THREE.Mesh(
      this.track(new THREE.OctahedronGeometry(0.075, 0)),
      beaconMat,
    );
    diamond.scale.set(0.75, 1.35, 0.75);
    beaconGroup.add(diamond);
    root.add(beaconGroup);

    const badgeCanvas = document.createElement('canvas');
    badgeCanvas.width = 512;
    badgeCanvas.height = 140;
    const badgeCtx = badgeCanvas.getContext('2d')!;
    const badgeTex = this.track(new THREE.CanvasTexture(badgeCanvas));
    badgeTex.colorSpace = THREE.SRGBColorSpace;
    const badgeMat = this.track(
      new THREE.MeshBasicMaterial({
        map: badgeTex,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const badgeMesh = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(0.7, 0.19)),
      badgeMat,
    );
    badgeMesh.position.set(0, 1.78, 0);
    badgeMesh.xb = { pointerEvents: 'none' };
    root.add(badgeMesh);

    const actor: CustomerActor = {
      spec,
      root,
      upperBodyGroup,
      headGroup,
      leftArmPivot,
      rightArmPivot,
      beaconGroup,
      beaconMat,
      badgeMesh,
      badgeTex,
      badgeCtx,
      badgeCanvas,
      lastBadgeState: '',
      celebrateTimer: 0,
    };

    this.redrawBadge(actor, false, false);
    return actor;
  }

  private redrawBadge(actor: CustomerActor, isActive: boolean, isCelebrating: boolean): void {
    const key = `${isActive}|${isCelebrating}`;
    if (key === actor.lastBadgeState) return;
    actor.lastBadgeState = key;

    const { badgeCtx: ctx, badgeCanvas: canvas } = actor;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const borderCol = isCelebrating
      ? '#4dd9a5'
      : isActive
        ? '#f7c948'
        : 'rgba(247, 201, 72, 0.45)';
    const bgCol = isCelebrating
      ? 'rgba(18, 52, 44, 0.94)'
      : isActive
        ? 'rgba(34, 22, 58, 0.94)'
        : 'rgba(24, 18, 44, 0.78)';

    ctx.fillStyle = bgCol;
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = isActive || isCelebrating ? 7 : 4;
    ctx.beginPath();
    ctx.roundRect(8, 8, W - 16, H - 16, 26);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff9f0';
    ctx.font = 'bold 36px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(actor.spec.name, W * 0.5, 48);

    ctx.fillStyle = isCelebrating ? '#6ee7b7' : isActive ? '#f7c948' : '#f4b59c';
    ctx.font = 'bold 26px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    const sub = isCelebrating
      ? '★ DELICIOUS FEAST! ★'
      : isActive
        ? 'ORDERING AT TABLE!'
        : actor.spec.title.toUpperCase();
    ctx.fillText(sub, W * 0.5, 96);

    actor.badgeTex.needsUpdate = true;
  }

  setActivePatron(patronName: string): void {
    this.activePatronName = patronName;
    for (const c of this.customers) {
      const isActive = c.spec.name === patronName;
      c.beaconGroup.visible = isActive || c.celebrateTimer > 0;
      this.redrawBadge(c, isActive, c.celebrateTimer > 0);
    }
  }

  /**
   * Returns exact delivery coordinates for Palmo to fly right up to the seated
   * patron's dining table and set the plated dish onto the oak tabletop.
   */
  getDeliverySpotForPatron(patronName?: string): PatronDeliverySpot {
    const targetName = patronName || this.activePatronName;
    const found = this.customers.find((c) => c.spec.name === targetName) ?? this.customers[0];
    return {
      standPos: found.spec.standPos.clone(),
      tableLookPos: found.spec.platePos.clone(),
      platePos: found.spec.platePos.clone(),
    };
  }

  getDeliveryTargetForPatron(patronName?: string): THREE.Vector3 {
    return this.getDeliverySpotForPatron(patronName).standPos;
  }

  /**
   * Physically places the served 3D plated dish onto the seated patron's wooden
   * dining table right in front of them!
   */
  placeServedDishOnTable(patronName: string, dishMesh: THREE.Group): THREE.Vector3 {
    const spot = this.getDeliverySpotForPatron(patronName);

    // Remove any older dish sitting in this same patron's plate spot
    for (let i = this.placedDishes.length - 1; i >= 0; i--) {
      if (this.placedDishes[i].patronName === patronName) {
        this.group.remove(this.placedDishes[i].mesh);
        this.placedDishes.splice(i, 1);
      }
    }

    dishMesh.position.copy(spot.platePos);
    dishMesh.rotation.set(0, 0, 0);
    dishMesh.scale.setScalar(1.0);
    this.group.add(dishMesh);

    this.placedDishes.push({
      mesh: dishMesh,
      patronName,
      age: 0,
      maxAge: 10.5,
      baseY: spot.platePos.y,
    });

    return spot.platePos.clone();
  }

  triggerCelebrate(patronName?: string): void {
    const targetName = patronName || this.activePatronName;
    for (const c of this.customers) {
      c.celebrateTimer = c.spec.name === targetName ? 3.8 : 1.8;
      c.beaconGroup.visible = true;
      this.redrawBadge(c, c.spec.name === this.activePatronName, true);
    }
  }

  update(dt: number, elapsed: number): void {
    // Flicker dining table wax candles
    for (let i = 0; i < this.tableCandleFlames.length; i++) {
      const f = this.tableCandleFlames[i];
      f.scale.y = 0.88 + Math.sin(elapsed * 13 + i * 2.1) * 0.22;
      f.scale.x = 0.92 + Math.cos(elapsed * 9 + i) * 0.12;
    }

    // Animate freshly served 3D dishes sitting on the wooden dining tables
    for (let i = this.placedDishes.length - 1; i >= 0; i--) {
      const pd = this.placedDishes[i];
      pd.age += dt;
      if (pd.age < 0.35) {
        // Gentle settle bounce when Palmo places the dish down
        const t = pd.age / 0.35;
        pd.mesh.position.y = pd.baseY + Math.sin(t * Math.PI) * 0.06;
        pd.mesh.scale.setScalar(0.85 + Math.sin(t * Math.PI * 0.5) * 0.15);
      } else if (pd.age > pd.maxAge - 0.6) {
        // Soft shrink-away after patron finishes enjoying the meal
        const fade = Math.max(0, (pd.maxAge - pd.age) / 0.6);
        pd.mesh.scale.setScalar(fade);
      } else {
        pd.mesh.position.y = pd.baseY;
        pd.mesh.scale.setScalar(1.0);
      }

      if (pd.age >= pd.maxAge) {
        this.group.remove(pd.mesh);
        this.placedDishes.splice(i, 1);
      }
    }

    // Animate seated patrons (keep their hips seated on the stools while leaning, waving & cheering!)
    for (const c of this.customers) {
      const isActive = c.spec.name === this.activePatronName;
      const celebrating = c.celebrateTimer > 0;

      if (c.celebrateTimer > 0) {
        c.celebrateTimer = Math.max(0, c.celebrateTimer - dt);
        if (c.celebrateTimer === 0) {
          c.beaconGroup.visible = isActive;
          this.redrawBadge(c, isActive, false);
        }
      }

      // Seated torso sway / happy bounce on the wooden stool
      c.upperBodyGroup.position.y =
        0.56 +
        (celebrating
          ? Math.abs(Math.sin(elapsed * 8.2 + c.spec.phase)) * 0.065
          : Math.sin(elapsed * 2.0 + c.spec.phase) * 0.012);
      c.upperBodyGroup.rotation.x = celebrating
        ? -0.06 + Math.sin(elapsed * 7 + c.spec.phase) * 0.06
        : 0.08 + Math.sin(elapsed * 1.4 + c.spec.phase) * 0.03;

      // Expressive seated head turns (glancing between table food, companions & kitchen!)
      c.headGroup.rotation.y = Math.sin(elapsed * 0.85 + c.spec.phase) * 0.24;
      c.headGroup.rotation.z = celebrating
        ? Math.sin(elapsed * 10 + c.spec.phase) * 0.12
        : Math.sin(elapsed * 1.3 + c.spec.phase) * 0.04;

      // Seated Arm Gestures: cheering overhead when served, eager wave when ordering, resting over table when chatting
      if (celebrating) {
        c.leftArmPivot.rotation.z = -2.45 + Math.sin(elapsed * 11 + c.spec.phase) * 0.32;
        c.rightArmPivot.rotation.z = 2.45 - Math.sin(elapsed * 11 + c.spec.phase) * 0.32;
        c.leftArmPivot.rotation.x = -0.35;
        c.rightArmPivot.rotation.x = -0.35;
      } else if (isActive) {
        c.rightArmPivot.rotation.z = 2.25 + Math.sin(elapsed * 6.2) * 0.34;
        c.rightArmPivot.rotation.x = -0.22;
        c.leftArmPivot.rotation.z = -0.15;
        c.leftArmPivot.rotation.x = -0.78 + Math.sin(elapsed * 1.8) * 0.06;
      } else {
        // Seated casually with forearms leaning forward toward the oak dining table
        c.leftArmPivot.rotation.z = -0.14;
        c.rightArmPivot.rotation.z = 0.14;
        c.leftArmPivot.rotation.x = -0.72 + Math.sin(elapsed * 1.4 + c.spec.phase) * 0.08;
        c.rightArmPivot.rotation.x = -0.68 - Math.sin(elapsed * 1.4 + c.spec.phase) * 0.08;
      }

      // Spin & bob golden order diamond above seated patron
      if (c.beaconGroup.visible) {
        c.beaconGroup.rotation.y = elapsed * (celebrating ? 4.5 : 2.1);
        c.beaconGroup.position.y = 1.56 + Math.sin(elapsed * 3.8 + c.spec.phase) * 0.045;
        c.beaconMat.color.setHex(celebrating ? 0x4dd9a5 : 0xf7c948);
        c.beaconMat.emissive.setHex(celebrating ? 0x34d399 : 0xf59e0b);
      }

      // Keep floating name badge angled legibly toward the kitchen chef at (0, 1.5, 0.5)
      c.badgeMesh.lookAt(0, 1.55, 0.55);
    }
  }

  dispose(): void {
    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
