import * as THREE from 'three';
import type { HeatLevel, SpellId } from '../game/cookingEngine';

export interface CauldronMonsterUpdateState {
  heatLevel: HeatLevel;
  stirSpeed: number;
  enchanted: boolean;
  liquidColor: THREE.Color;
  ingredientCount: number;
}

const _localDrag = new THREE.Vector3();
const _worldCenter = new THREE.Vector3();
const _flashColor = new THREE.Color();

/**
 * Living, expressive 3D Purple Cauldron Monster seated on the stone cooktop.
 *
 * Features a sculpted royal-purple cauldron body, clawed monster feet, horned
 * brass ear-handles, tracking amber eyes with blinking eyelids and expressive
 * eyebrows, a hinged fanged jaw with wagging tongue that opens wide whenever
 * an ingredient is dragged near, bubbling magical broth, stirring ladle, and
 * celebratory chomp/spell/brew animations.
 */
export class CauldronMonster {
  readonly group = new THREE.Group();

  private readonly disposables: Array<{ dispose: () => void }> = [];

  // Primary animated hierarchies
  private readonly bodyRig = new THREE.Group();
  private readonly liquidMesh: THREE.Mesh;
  private readonly liquidMat: THREE.MeshStandardMaterial;
  private readonly ladlePivot = new THREE.Group();
  private readonly runeRing: THREE.Mesh;
  private readonly runeRingMat: THREE.MeshStandardMaterial;
  private readonly dropHalo: THREE.Mesh;
  private readonly dropHaloMat: THREE.MeshStandardMaterial;

  // Monster facial & appendage rigs
  private readonly leftPupilGroup = new THREE.Group();
  private readonly rightPupilGroup = new THREE.Group();
  private readonly leftUpperLid: THREE.Mesh;
  private readonly rightUpperLid: THREE.Mesh;
  private readonly leftLowerLid: THREE.Mesh;
  private readonly rightLowerLid: THREE.Mesh;
  private readonly leftBrow: THREE.Mesh;
  private readonly rightBrow: THREE.Mesh;
  private readonly lowerJawGroup = new THREE.Group();
  private readonly mouthCavity: THREE.Mesh;
  private readonly tongueMesh: THREE.Mesh;
  private readonly cheekMat: THREE.MeshStandardMaterial;
  private readonly scleraMat: THREE.MeshStandardMaterial;
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly feetGroups: THREE.Group[] = [];
  private readonly bubbles: THREE.Mesh[] = [];
  private readonly bubblePhases: number[] = [];

  // Dynamic reaction & tracking state
  private ladleAngle = 0;
  private blinkTimer = 2.4;
  private blinkProgress = 0; // 0 = open, 1 = closed
  private isBlinking = false;

  private eatTimer = 0;
  private spellReactTimer = 0;
  private lastSpellReact: SpellId | null = null;
  private brewReactTimer = 0;
  private clearReactTimer = 0;

  private dragWorldPos: THREE.Vector3 | null = null;
  private dragOverDropZone = false;
  private hungryOpenness = 0;
  private eyeLookX = 0;
  private eyeLookY = 0;
  private bodyLeanX = 0;
  private bodyLeanZ = 0;

  constructor() {
    this.group.name = 'PurpleCauldronMonster';

    // Shared PBR Materials harmonized with the faceted Astroneer art style
    this.skinMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x7b2cbf,
        emissive: 0x3c096c,
        emissiveIntensity: 0.36,
        roughness: 0.42,
        metalness: 0.16,
        flatShading: true,
      }),
    );

    const darkPurpleMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x5a189a,
        emissive: 0x240046,
        emissiveIntensity: 0.28,
        roughness: 0.48,
        metalness: 0.2,
        flatShading: true,
      }),
    );

    const rimPurpleMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x9d4edd,
        emissive: 0x4c1d95,
        emissiveIntensity: 0.44,
        roughness: 0.34,
        metalness: 0.26,
        flatShading: true,
      }),
    );

    const hornMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x4361dc,
        roughness: 0.38,
        metalness: 0.24,
        flatShading: true,
      }),
    );

    const brassMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf7c948,
        roughness: 0.28,
        metalness: 0.45,
        flatShading: true,
      }),
    );

    const woodMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xeee6da,
        roughness: 0.46,
        metalness: 0.12,
        flatShading: true,
      }),
    );

    const boneMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfef9ec,
        roughness: 0.28,
        metalness: 0.06,
        flatShading: true,
      }),
    );

    this.scleraMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.72,
        roughness: 0.16,
        metalness: 0.08,
      }),
    );

    const pupilMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x140624,
        roughness: 0.08,
        metalness: 0.2,
      }),
    );

    const catchlightMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );

    const mawMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x1a0326,
        emissive: 0x2a063b,
        emissiveIntensity: 0.4,
        roughness: 0.9,
        metalness: 0.0,
      }),
    );

    const tongueMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf472b6,
        emissive: 0xbe185d,
        emissiveIntensity: 0.38,
        roughness: 0.35,
        metalness: 0.05,
      }),
    );

    this.cheekMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xc026d3,
        emissive: 0xd946ef,
        emissiveIntensity: 0.45,
        roughness: 0.38,
        metalness: 0.1,
      }),
    );

    this.liquidMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x7c3aed,
        emissive: 0x5b21b6,
        emissiveIntensity: 0.95,
        roughness: 0.16,
        metalness: 0.12,
      }),
    );

    this.runeRingMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xd8b4fe,
        emissive: 0xa855f7,
        emissiveIntensity: 0.45,
        roughness: 0.28,
        metalness: 0.6,
        transparent: true,
        opacity: 0.72,
      }),
    );

    this.dropHaloMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf0abfc,
        emissive: 0xe879f9,
        emissiveIntensity: 0.0,
        roughness: 0.2,
        metalness: 0.3,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      }),
    );

    // 1. Enchanted Rune Ring flush on the stone slab around the monster's feet
    this.runeRing = new THREE.Mesh(
      this.track(new THREE.RingGeometry(0.255, 0.31, 32)),
      this.runeRingMat,
    );
    this.runeRing.rotation.x = -Math.PI / 2;
    this.runeRing.position.y = 0.004;
    this.group.add(this.runeRing);

    // Hungry Drop-Target Halo floating around the monster's mouth/rim during drag-and-drop
    this.dropHalo = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.255, 0.015, 10, 36)),
      this.dropHaloMat,
    );
    this.dropHalo.rotation.x = Math.PI / 2;
    this.dropHalo.position.y = 0.325;
    this.group.add(this.dropHalo);

    // 2. Three Stubby Clawed Monster Feet grounding the cauldron on y = 0
    const footAngles = [Math.PI * 0.22, Math.PI * 0.78, -Math.PI * 0.5];
    const footLegGeo = this.track(new THREE.CylinderGeometry(0.036, 0.044, 0.055, 10));
    const clawGeo = this.track(new THREE.ConeGeometry(0.012, 0.036, 6));
    for (const angle of footAngles) {
      const foot = new THREE.Group();
      const radius = 0.145;
      foot.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      foot.rotation.y = Math.atan2(Math.cos(angle), Math.sin(angle));

      const leg = new THREE.Mesh(footLegGeo, darkPurpleMat);
      leg.position.y = 0.028;
      leg.castShadow = true;
      foot.add(leg);

      for (const offset of [-0.02, 0, 0.02]) {
        const claw = new THREE.Mesh(clawGeo, boneMat);
        claw.position.set(offset, 0.012, 0.045);
        claw.rotation.x = Math.PI * 0.44;
        foot.add(claw);
      }

      this.feetGroups.push(foot);
      this.group.add(foot);
    }

    // 3. Living Breathing Body Rig (pivoted near bottom-center so squash-and-stretch stays grounded!)
    this.bodyRig.position.y = 0.035;
    this.group.add(this.bodyRig);

    // Sculpted Purple Monster Cauldron Belly (LatheGeometry)
    const lathePoints = [
      new THREE.Vector2(0.0, 0.005),
      new THREE.Vector2(0.155, 0.012),
      new THREE.Vector2(0.235, 0.1),
      new THREE.Vector2(0.245, 0.195),
      new THREE.Vector2(0.195, 0.258),
      new THREE.Vector2(0.222, 0.285),
      new THREE.Vector2(0.2, 0.292),
      new THREE.Vector2(0.172, 0.248),
    ];
    const bodyGeo = this.track(new THREE.LatheGeometry(lathePoints, 32));
    const cauldronBody = new THREE.Mesh(bodyGeo, this.skinMat);
    cauldronBody.castShadow = true;
    cauldronBody.receiveShadow = true;
    this.bodyRig.add(cauldronBody);

    // Rolled Enchanted Rim Collar + 8 Hammered Brass Rivets
    const rimTorus = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.21, 0.018, 12, 32)),
      rimPurpleMat,
    );
    rimTorus.rotation.x = Math.PI / 2;
    rimTorus.position.y = 0.282;
    this.bodyRig.add(rimTorus);

    const rivetGeo = this.track(new THREE.SphereGeometry(0.01, 8, 8));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const rivet = new THREE.Mesh(rivetGeo, brassMat);
      rivet.position.set(Math.cos(a) * 0.218, 0.268, Math.sin(a) * 0.218);
      this.bodyRig.add(rivet);
    }

    // 4. Curved Monster Horn Ear-Handles on Left & Right Sides
    for (const side of [-1, 1] as const) {
      const hornCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.21, 0.205, -0.01),
        new THREE.Vector3(side * 0.275, 0.24, -0.005),
        new THREE.Vector3(side * 0.295, 0.315, 0.015),
        new THREE.Vector3(side * 0.255, 0.365, 0.03),
      ]);
      const hornMesh = new THREE.Mesh(
        this.track(new THREE.TubeGeometry(hornCurve, 14, 0.018, 10, false)),
        hornMat,
      );
      hornMesh.castShadow = true;
      this.bodyRig.add(hornMesh);

      const hornTip = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.017, 0.042, 10)), boneMat);
      hornTip.position.set(side * 0.252, 0.376, 0.034);
      hornTip.rotation.z = side * 0.55;
      hornTip.rotation.x = 0.18;
      this.bodyRig.add(hornTip);

      // Brass cauldron ear-ring dangling from each horn base
      const earRing = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.034, 0.007, 8, 16)), brassMat);
      earRing.position.set(side * 0.255, 0.195, -0.008);
      earRing.rotation.y = Math.PI / 2;
      this.bodyRig.add(earRing);
    }

    // 5. Expressive Monster Eyes (facing the player at +Z belly)
    const eyeRadius = 0.043;
    const eyeSocketGeo = this.track(new THREE.SphereGeometry(eyeRadius * 1.18, 16, 12));
    const scleraGeo = this.track(new THREE.SphereGeometry(eyeRadius, 18, 14));
    const pupilGeo = this.track(new THREE.SphereGeometry(eyeRadius * 0.52, 14, 12));
    const catchlightGeo = this.track(new THREE.SphereGeometry(eyeRadius * 0.16, 8, 8));
    const lidGeo = this.track(
      new THREE.SphereGeometry(eyeRadius * 1.08, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
    );
    const browGeo = this.track(new THREE.CapsuleGeometry(0.012, 0.046, 6, 10));

    const buildEye = (side: -1 | 1) => {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * 0.088, 0.185, 0.212);
      eyeGroup.rotation.y = side * 0.32;

      const socket = new THREE.Mesh(eyeSocketGeo, darkPurpleMat);
      socket.position.z = -0.012;
      eyeGroup.add(socket);

      const sclera = new THREE.Mesh(scleraGeo, this.scleraMat);
      eyeGroup.add(sclera);

      const pupilGroup = side === -1 ? this.leftPupilGroup : this.rightPupilGroup;
      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.z = eyeRadius * 0.72;
      pupil.scale.set(1, 1.08, 0.55);
      pupilGroup.add(pupil);

      const catchlight = new THREE.Mesh(catchlightGeo, catchlightMat);
      catchlight.position.set(0.011, 0.012, eyeRadius * 0.96);
      pupilGroup.add(catchlight);
      eyeGroup.add(pupilGroup);

      // Upper & lower eyelids for natural blinking & happy chomp squints
      const upperLid = new THREE.Mesh(lidGeo, darkPurpleMat);
      upperLid.rotation.x = -0.95;
      eyeGroup.add(upperLid);

      const lowerLid = new THREE.Mesh(lidGeo, darkPurpleMat);
      lowerLid.rotation.z = Math.PI;
      lowerLid.rotation.x = -1.25;
      eyeGroup.add(lowerLid);

      // Expressive brow ridge above the eye
      const brow = new THREE.Mesh(browGeo, rimPurpleMat);
      brow.position.set(0, 0.052, 0.016);
      brow.rotation.z = Math.PI / 2 - side * 0.16;
      eyeGroup.add(brow);

      this.bodyRig.add(eyeGroup);
      return { upperLid, lowerLid, brow };
    };

    const leftEye = buildEye(-1);
    const rightEye = buildEye(1);
    this.leftUpperLid = leftEye.upperLid;
    this.leftLowerLid = leftEye.lowerLid;
    this.leftBrow = leftEye.brow;
    this.rightUpperLid = rightEye.upperLid;
    this.rightLowerLid = rightEye.lowerLid;
    this.rightBrow = rightEye.brow;

    // 6. Glowing Violet-Magenta Cheek Spots
    const cheekGeo = this.track(new THREE.SphereGeometry(0.022, 12, 10));
    const cheekL = new THREE.Mesh(cheekGeo, this.cheekMat);
    cheekL.scale.set(1.25, 0.78, 0.45);
    cheekL.position.set(-0.155, 0.132, 0.184);
    cheekL.rotation.y = -0.62;
    this.bodyRig.add(cheekL);

    const cheekR = new THREE.Mesh(cheekGeo, this.cheekMat);
    cheekR.scale.set(1.25, 0.78, 0.45);
    cheekR.position.set(0.155, 0.132, 0.184);
    cheekR.rotation.y = 0.62;
    this.bodyRig.add(cheekR);

    // Decorative back-side monster spine ridges (looks awesome from every VR angle!)
    const spineGeo = this.track(new THREE.ConeGeometry(0.022, 0.052, 6));
    for (let i = 0; i < 3; i++) {
      const spine = new THREE.Mesh(spineGeo, rimPurpleMat);
      spine.position.set(0, 0.08 + i * 0.068, -0.235 + i * 0.008);
      spine.rotation.x = -Math.PI * 0.42;
      this.bodyRig.add(spine);
    }

    // 7. Hinged Monster Mouth, Upper & Lower Fangs, and Playful Tongue (+Z lower belly)
    const mouthAnchor = new THREE.Group();
    mouthAnchor.position.set(0, 0.105, 0.228);
    this.bodyRig.add(mouthAnchor);

    // Dark recessed maw cavity (scales vertically as the jaw opens wide!)
    this.mouthCavity = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.072, 16, 12)),
      mawMat,
    );
    this.mouthCavity.scale.set(1.28, 0.48, 0.42);
    this.mouthCavity.position.set(0, -0.008, -0.012);
    mouthAnchor.add(this.mouthCavity);

    // Upper lip ridge + 4 upper monster fangs
    const lipGeo = this.track(new THREE.TorusGeometry(0.082, 0.014, 10, 20, Math.PI));
    const upperLip = new THREE.Mesh(lipGeo, darkPurpleMat);
    upperLip.scale.set(1.08, 0.45, 0.8);
    upperLip.position.set(0, 0.006, 0.004);
    mouthAnchor.add(upperLip);

    const fangGeo = this.track(new THREE.ConeGeometry(0.012, 0.03, 6));
    const upperFangOffsets: Array<[number, number, number]> = [
      [-0.06, 0.005, 0.014],
      [-0.022, 0.011, 0.018],
      [0.022, 0.011, 0.018],
      [0.06, 0.005, 0.014],
    ];
    for (const [fx, fy, fz] of upperFangOffsets) {
      const fang = new THREE.Mesh(fangGeo, boneMat);
      fang.position.set(fx, fy, fz);
      fang.rotation.x = Math.PI;
      mouthAnchor.add(fang);
    }

    // Hinged lower jaw + lower fangs + tongue
    this.lowerJawGroup.position.set(0, -0.01, -0.01);
    mouthAnchor.add(this.lowerJawGroup);

    const lowerLip = new THREE.Mesh(lipGeo, darkPurpleMat);
    lowerLip.rotation.z = Math.PI;
    lowerLip.scale.set(1.04, 0.48, 0.8);
    lowerLip.position.set(0, -0.008, 0.014);
    this.lowerJawGroup.add(lowerLip);

    const lowerFangOffsets: Array<[number, number, number]> = [
      [-0.044, -0.006, 0.024],
      [0.0, -0.01, 0.026],
      [0.044, -0.006, 0.024],
    ];
    for (const [fx, fy, fz] of lowerFangOffsets) {
      const fang = new THREE.Mesh(fangGeo, boneMat);
      fang.scale.setScalar(0.85);
      fang.position.set(fx, fy, fz);
      this.lowerJawGroup.add(fang);
    }

    this.tongueMesh = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.034, 12, 10)),
      tongueMat,
    );
    this.tongueMesh.scale.set(1.15, 0.36, 1.35);
    this.tongueMesh.position.set(0, -0.012, 0.022);
    this.lowerJawGroup.add(this.tongueMesh);

    // 8. Glowing Bubbling Liquid Surface & Rising Broth Bubbles inside the Top Rim
    this.liquidMesh = new THREE.Mesh(
      this.track(new THREE.CircleGeometry(0.184, 28)),
      this.liquidMat,
    );
    this.liquidMesh.rotation.x = -Math.PI / 2;
    this.liquidMesh.position.y = 0.242;
    this.bodyRig.add(this.liquidMesh);

    const bubbleGeo = this.track(new THREE.SphereGeometry(0.018, 10, 8));
    const bubbleCoords: Array<[number, number]> = [
      [-0.075, -0.04],
      [0.068, -0.055],
      [0.01, 0.065],
      [-0.04, 0.055],
      [0.085, 0.025],
    ];
    bubbleCoords.forEach(([bx, bz], idx) => {
      const b = new THREE.Mesh(bubbleGeo, this.liquidMat);
      b.position.set(bx, 0.246, bz);
      this.bodyRig.add(b);
      this.bubbles.push(b);
      this.bubblePhases.push(idx * 1.35);
    });

    // 9. Animated Brass Stirring Ladle
    this.ladlePivot.position.set(0, 0.238, 0);
    const ladleShaft = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.008, 0.011, 0.42, 8)),
      woodMat,
    );
    ladleShaft.position.set(0.06, 0.12, 0);
    ladleShaft.rotation.z = -0.34;
    this.ladlePivot.add(ladleShaft);

    const ladleCup = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.036, 12, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55)),
      brassMat,
    );
    ladleCup.position.set(0, -0.05, 0);
    this.ladlePivot.add(ladleCup);
    this.bodyRig.add(this.ladlePivot);
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  /**
   * Updates the monster's live reaction to a dragged ingredient.
   */
  setDragState(dragWorldPos: THREE.Vector3 | null, isOverDropZone: boolean): void {
    this.dragWorldPos = dragWorldPos;
    this.dragOverDropZone = isOverDropZone;
  }

  /**
   * Plays a joyful chomp-and-gulp animation when fed an ingredient!
   */
  triggerEat(ingredientColorHex?: string): void {
    this.eatTimer = 0.85;
    if (ingredientColorHex) {
      _flashColor.set(ingredientColorHex);
      this.liquidMat.emissive.lerp(_flashColor, 0.55);
    }
  }

  triggerSpellReact(spell: SpellId): void {
    this.spellReactTimer = 0.72;
    this.lastSpellReact = spell;
  }

  triggerBrewReact(): void {
    this.brewReactTimer = 1.05;
  }

  triggerClearReact(): void {
    this.clearReactTimer = 0.55;
  }

  update(dt: number, elapsed: number, state: CauldronMonsterUpdateState): void {
    // Advance one-shot expressive reaction timers
    if (this.eatTimer > 0) this.eatTimer = Math.max(0, this.eatTimer - dt);
    if (this.spellReactTimer > 0) this.spellReactTimer = Math.max(0, this.spellReactTimer - dt);
    if (this.brewReactTimer > 0) this.brewReactTimer = Math.max(0, this.brewReactTimer - dt);
    if (this.clearReactTimer > 0) this.clearReactTimer = Math.max(0, this.clearReactTimer - dt);

    // 1. Natural blinking cadence
    if (!this.isBlinking) {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.isBlinking = true;
        this.blinkProgress = 0;
      }
    } else {
      this.blinkProgress += dt * 11.5;
      if (this.blinkProgress >= Math.PI) {
        this.isBlinking = false;
        this.blinkProgress = 0;
        this.blinkTimer = 2.6 + (Math.sin(elapsed * 7.3) * 0.5 + 0.5) * 2.8;
      }
    }
    const blinkAmount = this.isBlinking ? Math.sin(this.blinkProgress) : 0;

    // 2. Hungry / Eager tracking when an ingredient is dragged nearby
    let targetHungry = 0;
    let targetLookX = Math.sin(elapsed * 0.65) * 0.008;
    let targetLookY = Math.cos(elapsed * 0.45) * 0.004;
    let targetLeanX = 0;
    let targetLeanZ = 0;

    if (this.dragWorldPos) {
      this.group.getWorldPosition(_worldCenter);
      _localDrag.subVectors(this.dragWorldPos, _worldCenter);
      const horizDist = Math.hypot(_localDrag.x, _localDrag.z);

      // Eyes lock eagerly onto the floating ingredient
      targetLookX = THREE.MathUtils.clamp(_localDrag.x * 0.026, -0.017, 0.017);
      targetLookY = THREE.MathUtils.clamp((_localDrag.y - 0.24) * 0.025, -0.012, 0.015);

      // Mouth opens progressively wider as the ingredient nears the cauldron!
      const proximity = THREE.MathUtils.clamp(1 - (horizDist - 0.24) / 0.85, 0.18, 1.0);
      targetHungry = this.dragOverDropZone ? 1.0 : proximity * 0.72;

      targetLeanZ = THREE.MathUtils.clamp(-_localDrag.x * 0.12, -0.1, 0.1);
      targetLeanX = THREE.MathUtils.clamp(_localDrag.z * 0.09, -0.06, 0.09);
    }

    this.hungryOpenness = THREE.MathUtils.damp(this.hungryOpenness, targetHungry, 11, dt);
    this.eyeLookX = THREE.MathUtils.damp(this.eyeLookX, targetLookX, 12, dt);
    this.eyeLookY = THREE.MathUtils.damp(this.eyeLookY, targetLookY, 12, dt);
    this.bodyLeanX = THREE.MathUtils.damp(this.bodyLeanX, targetLeanX, 9, dt);
    this.bodyLeanZ = THREE.MathUtils.damp(this.bodyLeanZ, targetLeanZ, 9, dt);

    // 3. Organic Breathing + Reaction Squash-and-Stretch
    const heatBoost =
      state.heatLevel === 'dragonfire' ? 1.85 : state.heatLevel === 'simmer' ? 1.35 : 0.95;
    const breathSpeed = 2.1 + heatBoost * 0.8 + state.ingredientCount * 0.25;
    const breath = Math.sin(elapsed * breathSpeed) * 0.032;

    let extraSquashY = 0;
    let extraHopY = 0;
    let clearShakeZ = 0;

    if (this.eatTimer > 0) {
      const p = 1 - this.eatTimer / 0.85;
      // Big joyful gulp bounce!
      extraSquashY += Math.sin(p * Math.PI * 3) * 0.11 * (1 - p);
      extraHopY += Math.sin(Math.min(1, p * 2.2) * Math.PI) * 0.036;
    }

    if (this.brewReactTimer > 0) {
      const p = 1 - this.brewReactTimer / 1.05;
      extraSquashY += Math.sin(p * Math.PI * 4) * 0.13 * (1 - p);
      extraHopY += Math.sin(p * Math.PI) * 0.048;
    }

    if (this.spellReactTimer > 0) {
      const p = 1 - this.spellReactTimer / 0.72;
      extraSquashY += Math.sin(p * Math.PI * 2) * 0.08 * (1 - p);
    }

    if (this.clearReactTimer > 0) {
      const p = 1 - this.clearReactTimer / 0.55;
      clearShakeZ = Math.sin(p * Math.PI * 6) * 0.11 * (1 - p);
    }

    const eagerStretch = this.hungryOpenness * 0.055;
    const scaleY = 1 + breath + eagerStretch + extraSquashY;
    const scaleXZ = 1 / Math.sqrt(Math.max(0.75, scaleY));
    this.bodyRig.scale.set(scaleXZ, scaleY, scaleXZ);
    this.bodyRig.position.y = 0.035 + extraHopY;
    this.bodyRig.rotation.x = this.bodyLeanX;
    this.bodyRig.rotation.z = this.bodyLeanZ + clearShakeZ;

    // Subtle playful foot tap when excited or hungry
    const footRate = this.dragOverDropZone ? 11 : this.eatTimer > 0 ? 14 : 3.2;
    const footAmp = this.dragOverDropZone || this.eatTimer > 0 ? 0.08 : 0.015;
    for (let i = 0; i < this.feetGroups.length; i++) {
      this.feetGroups[i].rotation.x = Math.sin(elapsed * footRate + i * 2.1) * footAmp;
    }

    // 4. Eyes, Eyelids & Expressive Brows
    this.leftPupilGroup.position.set(this.eyeLookX, this.eyeLookY, 0);
    this.rightPupilGroup.position.set(this.eyeLookX, this.eyeLookY, 0);

    const happySquint =
      this.eatTimer > 0
        ? Math.sin((1 - this.eatTimer / 0.85) * Math.PI) * 0.85
        : this.brewReactTimer > 0
          ? Math.sin((1 - this.brewReactTimer / 1.05) * Math.PI) * 0.75
          : 0;
    const upperClose = Math.max(blinkAmount, happySquint * 0.35) - this.hungryOpenness * 0.28;
    const lowerRaise = Math.max(blinkAmount * 0.35, happySquint * 0.9);

    this.leftUpperLid.rotation.x = -0.95 + THREE.MathUtils.clamp(upperClose, -0.3, 1.0) * 0.95;
    this.rightUpperLid.rotation.x = this.leftUpperLid.rotation.x;
    this.leftLowerLid.rotation.x = -1.25 + lowerRaise * 0.75;
    this.rightLowerLid.rotation.x = this.leftLowerLid.rotation.x;

    // Eyebrows tilt up when hungry/eager, furrow under dragonfire
    const browLift = this.hungryOpenness * 0.012 + (this.brewReactTimer > 0 ? 0.01 : 0);
    const fieryTilt = state.heatLevel === 'dragonfire' ? 0.24 : 0;
    this.leftBrow.position.y = 0.052 + browLift;
    this.rightBrow.position.y = 0.052 + browLift;
    this.leftBrow.rotation.z = Math.PI / 2 + 0.16 - fieryTilt + this.hungryOpenness * 0.14;
    this.rightBrow.rotation.z = Math.PI / 2 - 0.16 + fieryTilt - this.hungryOpenness * 0.14;

    // Glowing eyes & rosy cheeks brighten when fed, enchanted, or dragonfire!
    const targetEyeGlow =
      this.dragOverDropZone || this.eatTimer > 0 || this.brewReactTimer > 0
        ? 1.35
        : state.heatLevel === 'dragonfire'
          ? 1.2
          : 0.72;
    this.scleraMat.emissiveIntensity = THREE.MathUtils.damp(
      this.scleraMat.emissiveIntensity,
      targetEyeGlow,
      8,
      dt,
    );

    const targetCheekGlow =
      this.eatTimer > 0 || this.dragOverDropZone || this.brewReactTimer > 0
        ? 1.35
        : state.enchanted
          ? 0.9
          : 0.42;
    this.cheekMat.emissiveIntensity = THREE.MathUtils.damp(
      this.cheekMat.emissiveIntensity,
      targetCheekGlow,
      8,
      dt,
    );

    // Subtle purple body shimmer when enchanted or spell-cast
    const targetSkinEmissive =
      this.spellReactTimer > 0 || this.brewReactTimer > 0
        ? 0.78
        : state.enchanted
          ? 0.58
          : 0.34;
    this.skinMat.emissiveIntensity = THREE.MathUtils.damp(
      this.skinMat.emissiveIntensity,
      targetSkinEmissive,
      7,
      dt,
    );

    // 5. Articulated Jaw & Tongue (Idle grin -> Wide Hungry Open -> Rapid Happy Chomp!)
    let jawOpen = 0.12 + Math.sin(elapsed * breathSpeed) * 0.05;
    if (this.eatTimer > 0) {
      // Double chomp chew!
      const p = 1 - this.eatTimer / 0.85;
      jawOpen = Math.abs(Math.sin(p * Math.PI * 3.5)) * 0.82 * (1 - p * 0.35);
    } else if (this.brewReactTimer > 0) {
      const p = 1 - this.brewReactTimer / 1.05;
      jawOpen = 0.25 + Math.sin(p * Math.PI) * 0.65;
    } else if (this.hungryOpenness > 0.02) {
      jawOpen = Math.max(jawOpen, 0.18 + this.hungryOpenness * 0.82);
    }

    this.lowerJawGroup.rotation.x = jawOpen * 0.82;
    this.lowerJawGroup.position.y = -0.01 - jawOpen * 0.022;
    this.mouthCavity.scale.y = 0.38 + jawOpen * 0.72;
    this.mouthCavity.position.y = -0.008 - jawOpen * 0.014;

    // Tongue wags playfully when eager to eat!
    this.tongueMesh.visible = jawOpen > 0.2;
    this.tongueMesh.position.x =
      this.hungryOpenness > 0.2 ? Math.sin(elapsed * 12) * 0.014 * this.hungryOpenness : 0;
    this.tongueMesh.position.z = 0.02 + jawOpen * 0.015;

    // 6. Bubbling Magical Broth, Bubbles, Ladle & Rune Ring
    this.liquidMat.color.lerp(state.liquidColor, Math.min(1, dt * 4));
    this.liquidMat.emissive.lerp(state.liquidColor, Math.min(1, dt * 4));
    this.liquidMat.emissiveIntensity = 0.65 + heatBoost * 0.35 + (this.eatTimer > 0 ? 0.5 : 0);
    this.liquidMesh.position.y = 0.242 + Math.sin(elapsed * (3 + heatBoost * 2)) * 0.006;

    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      const cycle = ((elapsed * (1.1 + heatBoost * 0.55) + this.bubblePhases[i]) % 1.4) / 1.4;
      const popScale = cycle < 0.8 ? Math.sin((cycle / 0.8) * Math.PI) : 0.001;
      b.scale.setScalar(Math.max(0.001, popScale * (0.75 + heatBoost * 0.25)));
      b.position.y = 0.242 + cycle * 0.022;
    }

    const spinRate =
      0.7 +
      state.stirSpeed * 2.4 +
      (this.spellReactTimer > 0 && this.lastSpellReact === 'stir' ? 3.5 : 0);
    this.ladleAngle += dt * spinRate;
    this.ladlePivot.rotation.y = this.ladleAngle;

    const targetRuneEmissive = state.enchanted ? 2.2 : this.dragOverDropZone ? 1.85 : 0.45;
    this.runeRingMat.emissiveIntensity = THREE.MathUtils.damp(
      this.runeRingMat.emissiveIntensity,
      targetRuneEmissive,
      6,
      dt,
    );
    this.runeRing.rotation.z = elapsed * (state.enchanted ? 1.3 : this.dragOverDropZone ? 1.6 : 0.28);

    // 7. Hungry Drop Halo Ring pulsing vividly when an ingredient is dragged over the monster
    const targetHaloOpacity = this.dragOverDropZone
      ? 0.92
      : this.dragWorldPos
        ? 0.38
        : 0.0;
    const targetHaloEmissive = this.dragOverDropZone ? 2.4 : this.dragWorldPos ? 1.1 : 0.0;
    this.dropHaloMat.opacity = THREE.MathUtils.damp(this.dropHaloMat.opacity, targetHaloOpacity, 10, dt);
    this.dropHaloMat.emissiveIntensity = THREE.MathUtils.damp(
      this.dropHaloMat.emissiveIntensity,
      targetHaloEmissive,
      10,
      dt,
    );
    const haloPulse = this.dragOverDropZone ? 1.05 + Math.sin(elapsed * 9) * 0.07 : 1.0;
    this.dropHalo.scale.setScalar(haloPulse);
    this.dropHalo.position.y = 0.325 + Math.sin(elapsed * 4.5) * 0.008;
  }

  dispose(): void {
    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
