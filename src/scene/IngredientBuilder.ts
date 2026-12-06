import * as THREE from 'three';
import * as xb from 'xrblocks';
import type { CraftedDish, IngredientDef, IngredientId } from '../game/cookingEngine';

/**
 * Interactive 3D sculpted medieval-fantasy ingredient perched on the floating-island
 * tavern cooktop, styled with faceted low-poly geometry in the vibrant Astroneer color palette.
 * Supports drag-and-drop into the Purple Cauldron Monster, pinch, touch, and mouse click.
 */
export class WhimsicalIngredientActor extends xb.Script {
  readonly def: IngredientDef;
  private readonly onPickStart: (id: IngredientId, event: xb.SelectEvent) => void;
  private readonly visuals = new THREE.Group();
  private readonly selectionRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshStandardMaterial>;
  private readonly hitProxy: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private readonly lockDome?: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshStandardMaterial>;
  private readonly basePos = new THREE.Vector3();
  private readonly dragLocalTarget = new THREE.Vector3();
  private isSelected = false;
  private isHovered = false;
  private isUnlocked = true;
  private isOrderNeeded = false;
  private isDragging = false;
  private isOverDropZone = false;
  private hopProgress = 1;
  private bobPhase = 0;
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private plaqueCanvas?: HTMLCanvasElement;
  private plaqueCtx?: CanvasRenderingContext2D;
  private plaqueTex?: THREE.CanvasTexture;
  private lastPlaqueKey = '';

  constructor(
    def: IngredientDef,
    position: THREE.Vector3,
    onPickStart: (id: IngredientId, event: xb.SelectEvent) => void,
  ) {
    super();
    this.def = def;
    this.onPickStart = onPickStart;
    this.name = `Ingredient: ${def.name}`;
    this.position.copy(position);
    this.basePos.copy(position);
    this.bobPhase = def.cooktopSlot * 1.15;

    // Carved medieval fantasy wooden / gilded stone trencher coaster (Astroneer faceted style)
    const coasterGeo = this.track(new THREE.CylinderGeometry(0.094, 0.104, 0.02, 8));
    const coasterMat = this.track(
      new THREE.MeshStandardMaterial({
        color: def.rarity === 'rare' ? 0xf7c948 : 0x7b4c42,
        roughness: def.rarity === 'rare' ? 0.3 : 0.72,
        metalness: def.rarity === 'rare' ? 0.62 : 0.1,
        flatShading: true,
      }),
    );
    const coaster = new THREE.Mesh(coasterGeo, coasterMat);
    coaster.position.y = 0.01;
    coaster.receiveShadow = true;
    this.add(coaster);

    // Warm cream/plum carved inner dish recess
    const recess = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.074, 0.08, 0.008, 8)),
      this.track(
        new THREE.MeshStandardMaterial({
          color: def.rarity === 'rare' ? 0x6b3fa0 : 0x4f3548,
          roughness: 0.65,
          flatShading: true,
        }),
      ),
    );
    recess.position.y = 0.021;
    this.add(recess);

    // Selection glow ring right around the wooden coaster
    const ringGeo = this.track(new THREE.RingGeometry(0.102, 0.128, 16));
    const ringMat = this.track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(def.glowHex),
        emissive: new THREE.Color(def.glowHex),
        emissiveIntensity: 0.45,
        roughness: 0.25,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.62,
      }),
    );
    this.selectionRing = new THREE.Mesh(ringGeo, ringMat);
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.position.y = 0.014;
    this.add(this.selectionRing);

    // Build bespoke multi-part 3D sculpted fantasy ingredient
    this.buildVisualModel();
    this.visuals.position.y = 0.026;
    this.add(this.visuals);

    // Generous invisible hit proxy so dragging/pinching in VR and desktop is effortless
    const hitGeo = this.track(new THREE.CylinderGeometry(0.13, 0.13, 0.26, 12));
    const hitMat = this.track(
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      }),
    );
    const hitProxy = new THREE.Mesh(hitGeo, hitMat);
    hitProxy.position.y = 0.13;
    hitProxy.userData.ingredientId = def.id;
    this.hitProxy = hitProxy;
    this.add(hitProxy);

    // Faceted arcane crystal ward dome for rare ingredients while locked
    if (def.rarity === 'rare') {
      const domeGeo = this.track(new THREE.IcosahedronGeometry(0.115, 1));
      const domeMat = this.track(
        new THREE.MeshStandardMaterial({
          color: 0x38e8ff,
          emissive: 0x2563eb,
          emissiveIntensity: 0.35,
          transparent: true,
          opacity: 0.34,
          roughness: 0.15,
          metalness: 0.18,
          flatShading: true,
          depthWrite: false,
        }),
      );
      this.lockDome = new THREE.Mesh(domeGeo, domeMat);
      this.lockDome.position.y = 0.105;
      this.add(this.lockDome);
      this.isUnlocked = false;
    }

    // Crisp, readable dynamic 3D nameplate + live status badge above the ingredient
    this.createPlaqueLabel();
    this.redrawPlaque();
  }

  private createPlaqueLabel(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 164;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    this.plaqueCanvas = canvas;
    this.plaqueCtx = ctx;
    const tex = this.track(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.plaqueTex = tex;

    const mat = this.track(
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      }),
    );
    const plane = new THREE.Mesh(this.track(new THREE.PlaneGeometry(0.24, 0.076)), mat);
    plane.position.set(0, 0.255, 0.035);
    plane.rotation.x = -0.2;
    plane.xb = { pointerEvents: 'none' };
    this.add(plane);
  }

  private redrawPlaque(): void {
    if (!this.plaqueCtx || !this.plaqueCanvas || !this.plaqueTex) return;
    const key = `${this.isUnlocked}|${this.isSelected}|${this.isOrderNeeded}|${this.isHovered}|${this.isDragging}|${this.isOverDropZone}`;
    if (key === this.lastPlaqueKey) return;
    this.lastPlaqueKey = key;

    const ctx = this.plaqueCtx;
    const W = this.plaqueCanvas.width;
    const H = this.plaqueCanvas.height;
    ctx.clearRect(0, 0, W, H);

    let bg = 'rgba(20, 17, 42, 0.95)';
    let border = this.def.glowHex;
    let statusText = `${this.def.aspect.toUpperCase()}  ·  DRAG / PINCH`;
    let statusColor = '#d8e2ff';

    if (!this.isUnlocked) {
      bg = 'rgba(22, 24, 46, 0.92)';
      border = '#64748b';
      statusText = 'LOCKED RARE';
      statusColor = '#94a3b8';
    } else if (this.isDragging && this.isOverDropZone) {
      bg = 'rgba(59, 7, 100, 0.98)';
      border = '#f0abfc';
      statusText = '★ DROP TO FEED!';
      statusColor = '#f7c948';
    } else if (this.isDragging) {
      bg = 'rgba(42, 22, 92, 0.97)';
      border = '#38e8ff';
      statusText = 'DRAG TO MONSTER →';
      statusColor = '#a5f3fc';
    } else if (this.isSelected) {
      bg = 'rgba(13, 52, 46, 0.97)';
      border = '#34d399';
      statusText = '✓ IN CAULDRON';
      statusColor = '#6ee7b7';
    } else if (this.isOrderNeeded) {
      bg = 'rgba(42, 28, 56, 0.97)';
      border = '#f7c948';
      statusText = '★ ORDER · DRAG IN';
      statusColor = '#fde047';
    } else if (this.isHovered) {
      bg = 'rgba(30, 26, 64, 0.97)';
      border = '#38e8ff';
      statusText = 'DRAG OR CLICK';
      statusColor = '#7dd3fc';
    }

    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = this.isDragging || this.isSelected || this.isOrderNeeded ? 8 : 6;
    ctx.beginPath();
    ctx.roundRect(6, 6, W - 12, H - 12, 24);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(46, 56, 16, 0, Math.PI * 2);
    ctx.fillStyle = this.def.colorHex;
    ctx.fill();
    ctx.strokeStyle = '#f8f4ec';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#fff9ec';
    ctx.font = 'bold 40px "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.def.shortName.toUpperCase(), 76, 56);

    ctx.strokeStyle = 'rgba(165, 243, 252, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(26, 96);
    ctx.lineTo(W - 26, 96);
    ctx.stroke();

    ctx.fillStyle = statusColor;
    ctx.font = 'bold 31px "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(statusText, W * 0.5, 128);

    this.plaqueTex.needsUpdate = true;
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  private buildVisualModel(): void {
    const primaryColor = new THREE.Color(this.def.colorHex);
    const glowColor = new THREE.Color(this.def.glowHex);

    switch (this.def.id) {
      case 'griffin_wing': {
        // 1. Gloomberry-Glazed Griffin Wing — sculpted bent golden roasted wing + purple berry glaze + green rosemary sprigs
        const wingMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xc97b36,
            roughness: 0.42,
            metalness: 0.08,
            flatShading: true,
          }),
        );
        const crispEdgeMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x99491c,
            roughness: 0.5,
            metalness: 0.06,
            flatShading: true,
          }),
        );
        const glazeMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x8b2fc9,
            emissive: 0x581c87,
            emissiveIntensity: 0.42,
            roughness: 0.14,
            metalness: 0.18,
            flatShading: true,
          }),
        );
        const berryMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x4c1d95,
            emissive: 0x7e22ce,
            emissiveIntensity: 0.45,
            roughness: 0.16,
            metalness: 0.2,
            flatShading: true,
          }),
        );
        const herbMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x2ec46a,
            emissive: 0x15803d,
            emissiveIntensity: 0.25,
            roughness: 0.55,
            flatShading: true,
          }),
        );

        const wingRoot = new THREE.Group();
        wingRoot.position.set(0, 0.02, 0);

        // Plump roasted lower drumette base
        const drumette = new THREE.Mesh(
          this.track(new THREE.CapsuleGeometry(0.036, 0.062, 5, 8)),
          wingMat,
        );
        drumette.position.set(0.014, 0.044, 0.008);
        drumette.rotation.z = 1.28;
        drumette.castShadow = true;
        wingRoot.add(drumette);

        // Angled upper wingette rising to the elbow joint
        const midWing = new THREE.Mesh(
          this.track(new THREE.CapsuleGeometry(0.028, 0.068, 5, 8)),
          wingMat,
        );
        midWing.position.set(-0.006, 0.108, 0);
        midWing.rotation.z = 0.54;
        midWing.castShadow = true;
        wingRoot.add(midWing);

        // Sweeping feathered griffin wingtip fanning right-upward
        const featherGeo = this.track(new THREE.ConeGeometry(0.017, 0.088, 5));
        const featherSpecs: Array<[number, number, number, number, number]> = [
          [0.03, 0.158, 0.0, -0.96, 1.0],
          [0.024, 0.146, 0.01, -1.16, 0.88],
          [0.018, 0.135, -0.01, -1.32, 0.76],
          [0.01, 0.125, 0.004, -1.48, 0.64],
        ];
        for (const [fx, fy, fz, rz, sc] of featherSpecs) {
          const feather = new THREE.Mesh(featherGeo, crispEdgeMat);
          feather.position.set(fx, fy, fz);
          feather.rotation.z = rz;
          feather.scale.set(0.75 * sc, sc, 0.42 * sc);
          wingRoot.add(feather);
        }

        // Glossy royal-purple gloomberry glaze pools dripping down the wing
        const glazeGeo = this.track(new THREE.DodecahedronGeometry(0.024, 0));
        const glazeSpots: Array<[number, number, number, number, number, number]> = [
          [-0.012, 0.056, 0.032, 1.25, 0.55, 0.65],
          [0.024, 0.052, 0.028, 1.0, 0.5, 0.6],
          [-0.004, 0.095, 0.026, 1.1, 0.65, 0.55],
          [-0.018, 0.132, 0.02, 0.85, 0.55, 0.55],
          [0.036, 0.16, 0.012, 0.9, 0.35, 0.45],
        ];
        for (const [gx, gy, gz, sx, sy, sz] of glazeSpots) {
          const pool = new THREE.Mesh(glazeGeo, glazeMat);
          pool.position.set(gx, gy, gz);
          pool.scale.set(sx, sy, sz);
          wingRoot.add(pool);
        }

        // Plump dark-violet gloomberries nestled in the glaze
        const berryGeo = this.track(new THREE.IcosahedronGeometry(0.0125, 0));
        const berrySpots: Array<[number, number, number]> = [
          [-0.026, 0.068, 0.038],
          [-0.004, 0.062, 0.042],
          [0.018, 0.088, 0.034],
          [0.006, 0.114, 0.03],
          [-0.016, 0.142, 0.025],
          [0.032, 0.048, -0.028],
        ];
        for (const [bx, by, bz] of berrySpots) {
          const berry = new THREE.Mesh(berryGeo, berryMat);
          berry.position.set(bx, by, bz);
          wingRoot.add(berry);
        }

        // Two bright green rosemary/thyme herb sprigs tucked behind the wing bend
        const sprigGeo = this.track(new THREE.CylinderGeometry(0.003, 0.004, 0.064, 5));
        const needleGeo = this.track(new THREE.ConeGeometry(0.006, 0.02, 4));
        for (const side of [-1, 1] as const) {
          const sprig = new THREE.Group();
          sprig.position.set(side * 0.012, 0.162, -0.012);
          sprig.rotation.z = -side * 0.3;
          const stem = new THREE.Mesh(sprigGeo, herbMat);
          stem.position.y = 0.026;
          sprig.add(stem);
          for (let n = 0; n < 4; n++) {
            const leaf = new THREE.Mesh(needleGeo, herbMat);
            leaf.position.set((n % 2 === 0 ? 1 : -1) * 0.008, 0.014 + n * 0.013, 0);
            leaf.rotation.z = (n % 2 === 0 ? -1 : 1) * 0.7;
            sprig.add(leaf);
          }
          wingRoot.add(sprig);
        }

        this.visuals.add(wingRoot);
        break;
      }

      case 'kraken_cutlet': {
        // 2. Kraken Tentacle Cutlet — curled spiral tentacle + pearl-white underside + glossy indigo ink glaze + 3D suckers
        const fleshMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xeae2ec,
            roughness: 0.56,
            metalness: 0.05,
            flatShading: true,
          }),
        );
        const inkGlazeMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x163878,
            emissive: 0x0c2461,
            emissiveIntensity: 0.42,
            roughness: 0.14,
            metalness: 0.35,
            flatShading: true,
          }),
        );
        const suckerOuterMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xd5c4d6,
            roughness: 0.48,
            flatShading: true,
          }),
        );
        const suckerCoreMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x3b2f45,
            roughness: 0.7,
            flatShading: true,
          }),
        );

        const coilGroup = new THREE.Group();
        coilGroup.position.set(0, 0.095, 0);

        // Sculpted tapered spiral tentacle coil built from smoothly decreasing faceted spheres/segments
        const segCount = 24;
        const segGeo = this.track(new THREE.DodecahedronGeometry(1, 0));
        const suckerGeo = this.track(new THREE.TorusGeometry(0.011, 0.0042, 5, 8));
        const suckerDotGeo = this.track(new THREE.CylinderGeometry(0.0065, 0.0065, 0.004, 6));

        for (let i = 0; i < segCount; i++) {
          const t = i / (segCount - 1);
          // 1.45-turn spiral starting thick at bottom-left, curling tight inward to tip
          const angle = Math.PI * 0.65 + t * Math.PI * 2.45;
          const spiralR = THREE.MathUtils.lerp(0.072, 0.012, Math.pow(t, 0.85));
          const thickness = THREE.MathUtils.lerp(0.032, 0.0085, Math.pow(t, 0.92));

          const x = Math.cos(angle) * spiralR;
          const y = Math.sin(angle) * spiralR;
          const z = Math.sin(t * Math.PI) * 0.014;

          // Pale pearl-cream tentacle meat core
          const seg = new THREE.Mesh(segGeo, fleshMat);
          seg.position.set(x, y, z);
          seg.scale.set(thickness * 1.15, thickness * 1.05, thickness * 0.92);
          seg.castShadow = true;
          coilGroup.add(seg);

          // Glossy deep-indigo ink glaze draped over the inner/top ridge
          const glaze = new THREE.Mesh(segGeo, inkGlazeMat);
          glaze.position.set(x * 0.82, y * 0.82 + thickness * 0.25, z + thickness * 0.26);
          glaze.scale.set(thickness * 0.96, thickness * 0.88, thickness * 0.72);
          coilGroup.add(glaze);

          // Sculpted suction cups lining the outer spiral curve
          if (i % 2 === 0 && i < segCount - 2) {
            const outDirX = Math.cos(angle);
            const outDirY = Math.sin(angle);
            const sc = THREE.MathUtils.lerp(1.1, 0.52, t);

            const cup = new THREE.Group();
            cup.position.set(
              x + outDirX * thickness * 0.96,
              y + outDirY * thickness * 0.96,
              z + 0.004,
            );
            cup.lookAt(
              x + outDirX * (thickness + 0.1),
              y + outDirY * (thickness + 0.1),
              z + 0.02,
            );
            cup.scale.setScalar(sc);

            const rim = new THREE.Mesh(suckerGeo, suckerOuterMat);
            cup.add(rim);
            const center = new THREE.Mesh(suckerDotGeo, suckerCoreMat);
            center.rotation.x = Math.PI / 2;
            cup.add(center);
            coilGroup.add(cup);
          }
        }

        // Two glossy midnight-ink glaze drips hanging off the lower coil
        const dripGeo = this.track(new THREE.ConeGeometry(0.008, 0.028, 5));
        for (const [dx, dy, dz] of [
          [0.028, -0.044, 0.024],
          [0.052, -0.026, 0.02],
        ] as Array<[number, number, number]>) {
          const drip = new THREE.Mesh(dripGeo, inkGlazeMat);
          drip.rotation.x = Math.PI;
          drip.position.set(dx, dy, dz);
          coilGroup.add(drip);
        }

        this.visuals.add(coilGroup);
        break;
      }

      case 'moonmilk_cheese': {
        // 3. Moonmilk Cheese Wheel — pearlescent opalescent wheel + pulled-out wedge slice + crescent moon stamp
        const rindMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xe8f4fb,
            emissive: 0x67b8e8,
            emissiveIntensity: 0.22,
            roughness: 0.22,
            metalness: 0.26,
            flatShading: true,
          }),
        );
        const pasteMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xfff5d6,
            emissive: 0xfde68a,
            emissiveIntensity: 0.14,
            roughness: 0.52,
            metalness: 0.04,
            flatShading: true,
          }),
        );
        const crescentMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x263159,
            emissive: 0x38e8ff,
            emissiveIntensity: 0.35,
            roughness: 0.3,
            flatShading: true,
          }),
        );

        const cheeseGroup = new THREE.Group();
        cheeseGroup.position.set(0, 0.015, 0);
        // Tilt slightly forward toward chef so crescent emblem & cut wedge shine!
        cheeseGroup.rotation.x = 0.28;

        const R = 0.078;
        const H = 0.056;
        const wedgeAngle = Math.PI * 0.36;
        const wheelStart = wedgeAngle * 0.5;
        const wheelSweep = Math.PI * 2 - wedgeAngle;

        // Main 3D wheel (with cut-out notch!)
        const wheel = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(R, R * 1.02, H, 16, 1, false, wheelStart, wheelSweep)),
          rindMat,
        );
        wheel.position.y = H * 0.5;
        wheel.castShadow = true;
        cheeseGroup.add(wheel);

        // Two creamy inner cut faces sealing the notch inside the main wheel
        const faceGeo = this.track(new THREE.PlaneGeometry(R, H));
        for (const a of [wheelStart, wheelStart + wheelSweep]) {
          const face = new THREE.Mesh(faceGeo, pasteMat);
          face.position.set(Math.sin(a) * R * 0.5, H * 0.5, Math.cos(a) * R * 0.5);
          face.rotation.y = a - Math.PI / 2;
          face.material = this.track(pasteMat.clone());
          (face.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
          cheeseGroup.add(face);
        }

        // Pulled-out triangular cheese wedge sitting proudly forward-left!
        const wedgeShape = new THREE.Shape();
        wedgeShape.moveTo(0, 0);
        wedgeShape.lineTo(Math.sin(-wedgeAngle * 0.48) * R, Math.cos(-wedgeAngle * 0.48) * R);
        wedgeShape.absarc(0, 0, R, Math.PI * 0.5 + wedgeAngle * 0.48, Math.PI * 0.5 - wedgeAngle * 0.48, true);
        wedgeShape.lineTo(0, 0);

        const wedgeGeo = this.track(
          new THREE.ExtrudeGeometry(wedgeShape, {
            depth: H,
            bevelEnabled: true,
            bevelThickness: 0.003,
            bevelSize: 0.003,
            bevelSegments: 1,
          }),
        );
        wedgeGeo.rotateX(Math.PI / 2);

        const wedgeGroup = new THREE.Group();
        wedgeGroup.position.set(0, H, 0.032);
        wedgeGroup.rotation.y = 0.06;
        const wedgeMesh = new THREE.Mesh(wedgeGeo, pasteMat);
        wedgeMesh.castShadow = true;
        wedgeGroup.add(wedgeMesh);

        // Pearlescent outer rind crust cap on the wedge
        const wedgeTop = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(R * 0.99, R * 0.99, 0.008, 6, 1, false, -wedgeAngle * 0.46, wedgeAngle * 0.92)),
          rindMat,
        );
        wedgeTop.position.y = 0.002;
        wedgeGroup.add(wedgeTop);
        cheeseGroup.add(wedgeGroup);

        // Sculpted Crescent Moon Emblem stamped onto the wheel top
        const crescent = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.022, 0.006, 5, 10, Math.PI * 1.35)),
          crescentMat,
        );
        crescent.rotation.x = Math.PI / 2;
        crescent.rotation.z = 0.7;
        crescent.position.set(0.004, H + 0.004, -0.012);
        cheeseGroup.add(crescent);

        this.visuals.add(cheeseGroup);
        break;
      }

      case 'glowcap_egg': {
        // 4. Glowcap Egg — cracked speckled dark-teal shell cup + glowing golden-cyan yolk + floating cracked top cap
        const shellMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x162d36,
            roughness: 0.52,
            metalness: 0.16,
            flatShading: true,
          }),
        );
        const innerShellMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xf0e4cf,
            roughness: 0.65,
            side: THREE.BackSide,
            flatShading: true,
          }),
        );
        const cyanSpotMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x5efce8,
            emissive: 0x22d3ee,
            emissiveIntensity: 1.55,
            roughness: 0.2,
            flatShading: true,
          }),
        );
        const violetSpotMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xa78bfa,
            emissive: 0x7c3aed,
            emissiveIntensity: 1.25,
            roughness: 0.25,
            flatShading: true,
          }),
        );
        const eggWhiteMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xe6fbff,
            emissive: 0x67e8f9,
            emissiveIntensity: 0.35,
            roughness: 0.18,
            flatShading: true,
          }),
        );
        const yolkMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xf7c948,
            emissive: 0xf59e0b,
            emissiveIntensity: 0.95,
            roughness: 0.14,
            metalness: 0.1,
            flatShading: true,
          }),
        );

        const eggGroup = new THREE.Group();

        // Bottom cracked eggshell bowl
        const lowerShell = new THREE.Mesh(
          this.track(new THREE.SphereGeometry(0.064, 12, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55)),
          shellMat,
        );
        lowerShell.position.y = 0.068;
        lowerShell.scale.set(1.0, 1.12, 1.0);
        lowerShell.castShadow = true;
        eggGroup.add(lowerShell);

        const innerBowl = new THREE.Mesh(
          this.track(new THREE.SphereGeometry(0.06, 12, 8, 0, Math.PI * 2, Math.PI * 0.46, Math.PI * 0.54)),
          innerShellMat,
        );
        innerBowl.position.y = 0.068;
        innerBowl.scale.set(1.0, 1.1, 1.0);
        eggGroup.add(innerBowl);

        // Jagged faceted crack teeth around the open rim
        const toothGeo = this.track(new THREE.ConeGeometry(0.015, 0.026, 4));
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const tooth = new THREE.Mesh(toothGeo, shellMat);
          tooth.position.set(Math.cos(a) * 0.06, 0.088 + (i % 2) * 0.006, Math.sin(a) * 0.06);
          tooth.rotation.y = -a;
          eggGroup.add(tooth);
        }

        // Egg-white pool + radiant golden yolk with glowing cyan center highlight
        const eggWhite = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.056, 0.05, 0.012, 10)),
          eggWhiteMat,
        );
        eggWhite.position.y = 0.075;
        eggGroup.add(eggWhite);

        const yolk = new THREE.Mesh(this.track(new THREE.IcosahedronGeometry(0.036, 1)), yolkMat);
        yolk.scale.set(1.05, 0.65, 1.05);
        yolk.position.y = 0.086;
        eggGroup.add(yolk);

        const yolkCore = new THREE.Mesh(
          this.track(new THREE.SphereGeometry(0.018, 10, 8)),
          cyanSpotMat,
        );
        yolkCore.scale.set(1.1, 0.48, 1.1);
        yolkCore.position.y = 0.104;
        eggGroup.add(yolkCore);

        // Floating cracked upper shell cap hovering slightly ajar above the yolk
        const topCap = new THREE.Mesh(
          this.track(new THREE.SphereGeometry(0.058, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42)),
          shellMat,
        );
        topCap.position.set(0.004, 0.132, -0.006);
        topCap.rotation.set(-0.22, 0.2, -0.14);
        topCap.scale.set(1.0, 1.12, 1.0);
        topCap.castShadow = true;
        eggGroup.add(topCap);

        // Bioluminescent cyan & violet speckles on both lower bowl and top cap
        const spotGeo = this.track(new THREE.OctahedronGeometry(0.0085, 0));
        const shellSpots: Array<[number, number, number, boolean]> = [
          [0.052, 0.055, 0.034, true],
          [-0.048, 0.052, 0.038, false],
          [0.016, 0.046, 0.06, true],
          [-0.022, 0.062, -0.056, true],
          [0.056, 0.066, -0.026, false],
          [-0.058, 0.068, -0.012, true],
          [0.028, 0.162, 0.036, true],
          [-0.03, 0.165, 0.03, false],
          [0.0, 0.184, -0.024, true],
        ];
        for (const [sx, sy, sz, isCyan] of shellSpots) {
          const sp = new THREE.Mesh(spotGeo, isCyan ? cyanSpotMat : violetSpotMat);
          sp.position.set(sx, sy, sz);
          eggGroup.add(sp);
        }

        this.visuals.add(eggGroup);
        break;
      }

      case 'drake_drumstick': {
        // 5. Ember-Scale Drake Drumstick — roasted fiery scaled meat haunch + glowing molten cracks + protruding ivory bone
        const lavaCoreMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xffb703,
            emissive: 0xff6b00,
            emissiveIntensity: 1.5,
            roughness: 0.25,
            flatShading: true,
          }),
        );
        const scaleMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xb8331a,
            emissive: 0x7c1d0c,
            emissiveIntensity: 0.32,
            roughness: 0.36,
            metalness: 0.14,
            flatShading: true,
          }),
        );
        const charScaleMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x8a2214,
            roughness: 0.48,
            metalness: 0.1,
            flatShading: true,
          }),
        );
        const boneMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xf6ebd4,
            roughness: 0.44,
            metalness: 0.06,
            flatShading: true,
          }),
        );

        const drumGroup = new THREE.Group();
        drumGroup.position.set(-0.008, 0.088, 0);
        // Iconic diagonal drumstick pose!
        drumGroup.rotation.z = -0.58;

        // Glowing molten-ember meat core (peeks through between armor scales!)
        const meatCore = new THREE.Mesh(
          this.track(new THREE.DodecahedronGeometry(0.056, 1)),
          lavaCoreMat,
        );
        meatCore.scale.set(0.95, 1.32, 0.92);
        meatCore.position.set(0, -0.015, 0);
        meatCore.castShadow = true;
        drumGroup.add(meatCore);

        // Layered faceted crimson-orange dragon armor scales wrapping the haunch
        const scaleGeo = this.track(new THREE.CylinderGeometry(0.016, 0.022, 0.014, 6));
        const ringRows: Array<{ y: number; r: number; count: number }> = [
          { y: -0.052, r: 0.044, count: 6 },
          { y: -0.02, r: 0.054, count: 8 },
          { y: 0.015, r: 0.047, count: 7 },
          { y: 0.045, r: 0.032, count: 5 },
        ];
        for (let rowIdx = 0; rowIdx < ringRows.length; rowIdx++) {
          const row = ringRows[rowIdx];
          for (let i = 0; i < row.count; i++) {
            const a = (i / row.count) * Math.PI * 2 + rowIdx * 0.42;
            const plate = new THREE.Mesh(
              scaleGeo,
              (i + rowIdx) % 3 === 0 ? charScaleMat : scaleMat,
            );
            plate.position.set(Math.cos(a) * row.r, row.y, Math.sin(a) * row.r);
            plate.lookAt(Math.cos(a) * (row.r + 0.1), row.y + 0.02, Math.sin(a) * (row.r + 0.1));
            plate.rotateX(Math.PI / 2);
            drumGroup.add(plate);
          }
        }

        // Roasted underside meat bulb cap
        const bottomCap = new THREE.Mesh(
          this.track(new THREE.DodecahedronGeometry(0.042, 0)),
          scaleMat,
        );
        bottomCap.scale.set(1.0, 0.72, 1.0);
        bottomCap.position.set(0, -0.072, 0);
        drumGroup.add(bottomCap);

        // Chunky protruding ivory drumstick bone + twin knuckle knobs!
        const boneShaft = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.011, 0.015, 0.078, 7)),
          boneMat,
        );
        boneShaft.position.set(0, 0.088, 0);
        drumGroup.add(boneShaft);

        const knuckleGeo = this.track(new THREE.DodecahedronGeometry(0.016, 0));
        for (const side of [-1, 1] as const) {
          const knob = new THREE.Mesh(knuckleGeo, boneMat);
          knob.position.set(side * 0.012, 0.128, 0);
          drumGroup.add(knob);
        }

        // Two floating ember sparks rising off the hot scales
        const sparkGeo = this.track(new THREE.OctahedronGeometry(0.008, 0));
        for (const [sx, sy, sz] of [
          [-0.052, 0.04, 0.03],
          [0.055, -0.02, -0.028],
        ] as Array<[number, number, number]>) {
          const sp = new THREE.Mesh(sparkGeo, lavaCoreMat);
          sp.position.set(sx, sy, sz);
          drumGroup.add(sp);
        }

        this.visuals.add(drumGroup);
        break;
      }

      case 'phoenix_spice': {
        // Rare Ingredient 1: Gilded Chalice holding glowing Phoenix Feather Plume
        const cupMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xf7c948,
            roughness: 0.28,
            metalness: 0.62,
            flatShading: true,
          }),
        );
        const cup = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.048, 0.03, 0.056, 6)),
          cupMat,
        );
        cup.position.y = 0.028;
        this.visuals.add(cup);

        const featherMat = this.track(
          new THREE.MeshStandardMaterial({
            color: primaryColor,
            emissive: glowColor,
            emissiveIntensity: 0.95,
            roughness: 0.25,
            flatShading: true,
          }),
        );
        const plume = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.035, 0.14, 5)), featherMat);
        plume.position.y = 0.11;
        plume.rotation.z = -0.18;
        this.visuals.add(plume);

        const sidePlume = new THREE.Mesh(
          this.track(new THREE.ConeGeometry(0.024, 0.098, 5)),
          featherMat,
        );
        sidePlume.position.set(-0.024, 0.096, 0.01);
        sidePlume.rotation.z = 0.32;
        this.visuals.add(sidePlume);
        break;
      }

      case 'celestial_dew': {
        // Rare Ingredient 2: Faceted Silver Stand & Glowing Celestial Dewdrop Orb
        const standMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xe8e4ef,
            roughness: 0.28,
            metalness: 0.52,
            flatShading: true,
          }),
        );
        const stand = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.032, 0.048, 0.032, 6)),
          standMat,
        );
        stand.position.y = 0.016;
        this.visuals.add(stand);

        const dewMat = this.track(
          new THREE.MeshStandardMaterial({
            color: primaryColor,
            emissive: glowColor,
            emissiveIntensity: 1.0,
            roughness: 0.18,
            metalness: 0.18,
            flatShading: true,
          }),
        );
        const drop = new THREE.Mesh(this.track(new THREE.OctahedronGeometry(0.05, 0)), dewMat);
        drop.scale.set(0.88, 1.38, 0.88);
        drop.position.y = 0.1;
        this.visuals.add(drop);

        const orbit = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.072, 0.006, 6, 18)),
          standMat,
        );
        orbit.position.y = 0.1;
        orbit.rotation.x = Math.PI * 0.35;
        this.visuals.add(orbit);
        break;
      }
    }
  }

  getHitProxy(): THREE.Mesh {
    return this.hitProxy;
  }

  getUnlocked(): boolean {
    return this.isUnlocked;
  }

  setUnlocked(unlocked: boolean): void {
    this.isUnlocked = unlocked;
    if (this.lockDome) {
      this.lockDome.visible = !unlocked;
    }
    this.redrawPlaque();
  }

  setSelected(selected: boolean): void {
    if (selected && !this.isSelected) {
      this.hopProgress = 0;
    }
    this.isSelected = selected;
    this.redrawPlaque();
  }

  setOrderNeeded(needed: boolean): void {
    if (this.isOrderNeeded === needed) return;
    this.isOrderNeeded = needed;
    this.redrawPlaque();
  }

  setDragging(dragging: boolean, overDropZone = false): void {
    this.isDragging = dragging;
    this.isOverDropZone = dragging && overDropZone;
    if (!dragging) {
      this.dragLocalTarget.set(0, 0.026, 0);
    }
    this.redrawPlaque();
  }

  setDragWorldPosition(worldPos: THREE.Vector3, overDropZone: boolean): void {
    this.isDragging = true;
    this.dragLocalTarget.set(
      worldPos.x - this.basePos.x,
      Math.max(0.06, worldPos.y - this.basePos.y),
      worldPos.z - this.basePos.z,
    );
    if (this.isOverDropZone !== overDropZone) {
      this.isOverDropZone = overDropZone;
      this.redrawPlaque();
    }
  }

  onHoverEnter(): void {
    this.isHovered = true;
    this.redrawPlaque();
  }

  onHoverExit(): void {
    this.isHovered = false;
    this.redrawPlaque();
  }

  onObjectSelectStart(event: xb.SelectEvent): void {
    event.stopPropagation();
    this.onPickStart(this.def.id, event);
  }

  updateActor(dt: number, elapsed: number): void {
    if (this.hopProgress < 1) {
      this.hopProgress = Math.min(1, this.hopProgress + dt * 3.4);
    }
    const hopArc = Math.sin(this.hopProgress * Math.PI) * 0.09;

    const hoverLift = this.isHovered && this.isUnlocked ? 0.028 : 0;
    const selectLift = this.isSelected ? 0.048 : 0;
    const idleBob = this.isUnlocked ? Math.sin(elapsed * 2.2 + this.bobPhase) * 0.01 : 0;

    if (this.isDragging) {
      const prevX = this.visuals.position.x;
      const prevZ = this.visuals.position.z;
      this.visuals.position.x = THREE.MathUtils.damp(this.visuals.position.x, this.dragLocalTarget.x, 18, dt);
      this.visuals.position.y = THREE.MathUtils.damp(this.visuals.position.y, this.dragLocalTarget.y, 18, dt);
      this.visuals.position.z = THREE.MathUtils.damp(this.visuals.position.z, this.dragLocalTarget.z, 18, dt);

      const vx = (this.visuals.position.x - prevX) / Math.max(dt, 0.008);
      const vz = (this.visuals.position.z - prevZ) / Math.max(dt, 0.008);
      this.visuals.rotation.z = THREE.MathUtils.damp(
        this.visuals.rotation.z,
        THREE.MathUtils.clamp(-vx * 0.14, -0.35, 0.35),
        12,
        dt,
      );
      this.visuals.rotation.x = THREE.MathUtils.damp(
        this.visuals.rotation.x,
        THREE.MathUtils.clamp(vz * 0.14, -0.35, 0.35),
        12,
        dt,
      );
      this.visuals.rotation.y += dt * (this.isOverDropZone ? 3.8 : 2.1);

      const dropPulse = this.isOverDropZone ? 1.28 + Math.sin(elapsed * 12) * 0.08 : 1.2;
      const nextScale = THREE.MathUtils.damp(this.visuals.scale.x, dropPulse, 14, dt);
      this.visuals.scale.setScalar(nextScale);
    } else {
      const restY = 0.026 + idleBob + hoverLift + selectLift + hopArc;
      this.visuals.position.x = THREE.MathUtils.damp(this.visuals.position.x, 0, 14, dt);
      this.visuals.position.y = THREE.MathUtils.damp(this.visuals.position.y, restY, 14, dt);
      this.visuals.position.z = THREE.MathUtils.damp(this.visuals.position.z, 0, 14, dt);
      this.visuals.rotation.x = THREE.MathUtils.damp(this.visuals.rotation.x, 0, 12, dt);
      this.visuals.rotation.z = THREE.MathUtils.damp(this.visuals.rotation.z, 0, 12, dt);
      this.visuals.rotation.y += dt * (this.isSelected ? 1.85 : this.isHovered ? 1.15 : 0.48);

      const targetScale = this.isSelected ? 1.16 : this.isHovered && this.isUnlocked ? 1.09 : 1.0;
      const nextScale = THREE.MathUtils.damp(this.visuals.scale.x, targetScale, 10, dt);
      this.visuals.scale.setScalar(nextScale);
    }

    const ringMat = this.selectionRing.material;
    const targetEmissive = !this.isUnlocked
      ? 0.08
      : this.isDragging
        ? 2.8
        : this.isSelected
          ? 2.4
          : this.isHovered
            ? 1.45
            : 0.45;
    ringMat.emissiveIntensity = THREE.MathUtils.damp(ringMat.emissiveIntensity, targetEmissive, 10, dt);
    ringMat.opacity = !this.isUnlocked
      ? 0.2
      : this.isDragging || this.isSelected
        ? 0.96
        : this.isHovered
          ? 0.85
          : 0.52;
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}

/**
 * Builds a composite faceted medieval-fantasy plated dish in the Astroneer color palette
 * that sits on the serving pass, gets grabbed by Palmo, and is placed right onto the
 * seated customer's wooden dining table!
 */
export function buildPlatedDishMesh(dish: CraftedDish): THREE.Group {
  const group = new THREE.Group();
  group.name = `PlatedDish: ${dish.name}`;

  const mainCol = new THREE.Color(dish.dishColor);
  const accentCol = new THREE.Color(dish.accentColor);

  const plateMat = new THREE.MeshStandardMaterial({
    color: dish.isRare ? 0xf7c948 : 0xd9d2c9,
    roughness: 0.34,
    metalness: dish.isRare ? 0.65 : 0.42,
    flatShading: true,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xf7c948,
    emissive: 0xd97706,
    emissiveIntensity: 0.42,
    roughness: 0.25,
    flatShading: true,
  });
  const foodMat = new THREE.MeshStandardMaterial({
    color: mainCol,
    emissive: mainCol,
    emissiveIntensity: 0.35,
    roughness: 0.38,
    metalness: 0.1,
    flatShading: true,
  });
  const garnishMat = new THREE.MeshStandardMaterial({
    color: accentCol,
    emissive: accentCol,
    emissiveIntensity: 0.95,
    roughness: 0.22,
    metalness: 0.25,
    flatShading: true,
  });

  // Faceted medieval pewter / gold charger plate
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.02, 10), plateMat);
  plate.position.y = 0.01;
  group.add(plate);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.146, 0.006, 6, 10), trimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.018;
  group.add(rim);

  if (dish.vessel === 'bowl') {
    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.118, 0.075, 0.072, 10),
      new THREE.MeshStandardMaterial({ color: 0x8b4c3d, roughness: 0.62, flatShading: true }),
    );
    bowl.position.y = 0.05;
    group.add(bowl);

    const broth = new THREE.Mesh(new THREE.CircleGeometry(0.106, 10), foodMat);
    broth.rotation.x = -Math.PI / 2;
    broth.position.y = 0.087;
    group.add(broth);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.016, 0), garnishMat);
      orb.position.set(Math.cos(a) * 0.044, 0.094, Math.sin(a) * 0.044);
      group.add(orb);
    }
  } else if (dish.vessel === 'chalice') {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.038, 0.08, 8), plateMat);
    stem.position.y = 0.056;
    group.add(stem);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.032, 0.092, 8), plateMat);
    cup.position.y = 0.136;
    group.add(cup);
    const elixir = new THREE.Mesh(new THREE.CircleGeometry(0.064, 8), foodMat);
    elixir.rotation.x = -Math.PI / 2;
    elixir.position.y = 0.184;
    group.add(elixir);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.007, 6, 12), garnishMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.194;
    group.add(halo);
  } else if (dish.vessel === 'tart') {
    const crust = new THREE.Mesh(
      new THREE.CylinderGeometry(0.118, 0.106, 0.044, 10),
      new THREE.MeshStandardMaterial({ color: 0xe8a86b, roughness: 0.65, flatShading: true }),
    );
    crust.position.y = 0.04;
    group.add(crust);
    const filling = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.014, 10), foodMat);
    filling.position.y = 0.062;
    group.add(filling);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.017, 0), garnishMat);
      gem.position.set(Math.cos(a) * 0.052, 0.08, Math.sin(a) * 0.052);
      group.add(gem);
    }
  } else {
    const roast = new THREE.Mesh(new THREE.DodecahedronGeometry(0.078, 0), foodMat);
    roast.scale.set(1.25, 0.72, 0.92);
    roast.position.y = 0.066;
    group.add(roast);

    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.008, 6, 10), garnishMat);
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 0.118;
    group.add(crown);
  }

  return group;
}
