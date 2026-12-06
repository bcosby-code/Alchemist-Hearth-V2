import * as THREE from 'three';
import greenHandMonsterUrl from '../assets/images/green_hand_monster_server_1796559257839.jpg';

export const GREEN_HAND_MONSTER_PORTRAIT_URL = greenHandMonsterUrl;

export type WaiterState =
  | 'idle_hidden'
  | 'approaching'
  | 'bowing'
  | 'presenting'
  | 'serving_depart'
  | 'serving_at_table'
  | 'returning_home'
  | 'returning_empty';

export interface WaiterCallbacks {
  /** Called when Palmo arrives at the serving pass to grab the plated 3D dish */
  onArrivedAtPass: () => { hasDish: boolean; dishMesh: THREE.Group | null };
  /** Called right as Palmo sets the 3D plated dish down onto the seated patron's dining table */
  onDeliverAtTable?: (dishMesh: THREE.Group | null) => void;
  /** Called once table service completes so crowns & the next order advance */
  onServedComplete: () => void;
}

/**
 * Loads the generated green one-eyed hand monster portrait and performs a
 * border-connected BFS flood fill to make ONLY the exterior white backdrop
 * transparent — preserving 100% of the monster's white eyeball sclera and
 * crisp shaded waiter cuff!
 */
function createKeyedMonsterTexture(url: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const w = 512;
    const h = 512;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const visited = new Uint8Array(w * h);
    const isBg = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let qHead = 0;
    let qTail = 0;

    const isExteriorWhite = (idx: number): boolean => {
      const p = idx * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      return minC >= 232 && maxC - minC <= 18;
    };

    const enqueueIfWhite = (x: number, y: number) => {
      const idx = y * w + x;
      if (visited[idx]) return;
      visited[idx] = 1;
      if (isExteriorWhite(idx)) {
        isBg[idx] = 1;
        queue[qTail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      enqueueIfWhite(x, 0);
      enqueueIfWhite(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      enqueueIfWhite(0, y);
      enqueueIfWhite(w - 1, y);
    }

    while (qHead < qTail) {
      const idx = queue[qHead++];
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0) enqueueIfWhite(x - 1, y);
      if (x < w - 1) enqueueIfWhite(x + 1, y);
      if (y > 0) enqueueIfWhite(x, y - 1);
      if (y < h - 1) enqueueIfWhite(x, y + 1);
    }

    for (let idx = 0; idx < w * h; idx++) {
      if (isBg[idx]) {
        data[idx * 4 + 3] = 0;
      } else {
        const x = idx % w;
        const y = (idx - x) / w;
        const nearBg =
          (x > 0 && isBg[idx - 1]) ||
          (x < w - 1 && isBg[idx + 1]) ||
          (y > 0 && isBg[idx - w]) ||
          (y < h - 1 && isBg[idx + w]);
        if (nearBg) {
          const p = idx * 4;
          const lum = (data[p] + data[p + 1] + data[p + 2]) / 3;
          if (lum > 205) {
            data[p + 3] = Math.round(((245 - Math.min(245, lum)) / 40) * 255);
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    tex.needsUpdate = true;
  };
  img.src = url;

  return tex;
}

/**
 * Palmo — The Floating Green One-Eyed Hand Monster Tavern Server!
 *
 * When "Hands!" speech (or the Brass Service Bell) is activated:
 *  1. Palmo zips smoothly from the tavern hall to the carved oak serving pass.
 *  2. Bows politely and grabs the plated 3D dish onto Palmo's oak-and-brass tavern tray.
 *  3. Glides around the hearth along a collision-free route right up to the seated
 *     customer NPC's wooden dining table.
 *  4. Faces the seated patron, leans over their table, and physically sets the 3D
 *     plated meal onto the table while the seated patron cheers, before gliding
 *     back to Palmo's standby hover perch!
 */
export class WaiterCharacter {
  readonly group = new THREE.Group();
  private readonly floatRig = new THREE.Group();
  private readonly bodyTiltGroup = new THREE.Group();
  private readonly trayAnchor = new THREE.Group();
  private readonly clocheDome: THREE.Mesh;
  private readonly hoverRingOuter: THREE.Mesh;
  private readonly hoverRingInner: THREE.Mesh;
  private readonly sparkles: THREE.Mesh[] = [];
  private carriedDish: THREE.Group | null = null;

  private state: WaiterState = 'idle_hidden';
  private stateTimer = 0;
  private elapsed = 0;
  private deliveredAtTable = false;

  private readonly spawnPos = new THREE.Vector3();
  private readonly stopPos = new THREE.Vector3();
  private readonly deliveryStandPos = new THREE.Vector3();
  private readonly deliveryLookPos = new THREE.Vector3();
  private routeWaypoints: THREE.Vector3[] = [];
  private routeIndex = 0;

  private readonly callbacks: WaiterCallbacks;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(
    spawnPos: THREE.Vector3,
    stopPos: THREE.Vector3,
    callbacks: WaiterCallbacks,
  ) {
    this.spawnPos.copy(spawnPos);
    this.stopPos.copy(stopPos);
    this.deliveryStandPos.copy(spawnPos);
    this.deliveryLookPos.copy(spawnPos);
    this.callbacks = callbacks;
    this.group.name = 'PalmoHandMonsterServer';
    this.group.position.copy(spawnPos);
    this.group.visible = true;

    this.group.rotation.y = Math.atan2(-1.4, 0.85);

    this.floatRig.position.y = 1.24;
    this.group.add(this.floatRig);
    this.floatRig.add(this.bodyTiltGroup);

    // 1. Keyed 3D Cutout of the Generated Floating Green One-Eyed Hand Monster
    const monsterTex = this.track(createKeyedMonsterTexture(greenHandMonsterUrl));
    const spriteGeo = this.track(new THREE.PlaneGeometry(0.92, 0.92));
    const frontMat = this.track(
      new THREE.MeshBasicMaterial({
        map: monsterTex,
        transparent: true,
        alphaTest: 0.08,
        side: THREE.DoubleSide,
      }),
    );

    const frontSprite = new THREE.Mesh(spriteGeo, frontMat);
    frontSprite.position.set(0, 0.14, 0.014);
    this.bodyTiltGroup.add(frontSprite);

    const backSprite = new THREE.Mesh(spriteGeo, frontMat);
    backSprite.position.set(0, 0.14, -0.014);
    this.bodyTiltGroup.add(backSprite);

    const auraMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x4dd9a5,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const aura = new THREE.Mesh(this.track(new THREE.CircleGeometry(0.45, 16)), auraMat);
    aura.position.set(0, 0.14, -0.032);
    this.bodyTiltGroup.add(aura);

    // 2. Medieval Arcane Levitation Rings in Astroneer Gold & Emerald Palette
    const brassGoldMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf7c948,
        emissive: 0xd97706,
        emissiveIntensity: 0.42,
        roughness: 0.28,
        metalness: 0.55,
        flatShading: true,
      }),
    );
    const emeraldGlowMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x4dd9a5,
        emissive: 0x34d399,
        emissiveIntensity: 1.35,
        roughness: 0.2,
        flatShading: true,
      }),
    );
    const oakTrayMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x87524c,
        roughness: 0.68,
        metalness: 0.08,
        flatShading: true,
      }),
    );
    const violetGemMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xc084fc,
        emissive: 0x9b5de5,
        emissiveIntensity: 0.9,
        roughness: 0.22,
        flatShading: true,
      }),
    );

    this.hoverRingOuter = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.24, 0.017, 6, 8)),
      brassGoldMat,
    );
    this.hoverRingOuter.rotation.x = Math.PI / 2;
    this.hoverRingOuter.position.y = -0.34;
    this.floatRig.add(this.hoverRingOuter);

    this.hoverRingInner = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.16, 0.012, 6, 8)),
      emeraldGlowMat,
    );
    this.hoverRingInner.rotation.x = Math.PI / 2;
    this.hoverRingInner.position.y = -0.4;
    this.floatRig.add(this.hoverRingInner);

    // 4 tiny orbiting arcane sparkles around Palmo
    const sparkleGeo = this.track(new THREE.OctahedronGeometry(0.024, 0));
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(sparkleGeo, i % 2 === 0 ? emeraldGlowMat : violetGemMat);
      this.floatRig.add(sp);
      this.sparkles.push(sp);
    }

    // 3. Carved Oak & Forged Brass Tavern Serving Platter + Shimmering Arcane Cloche
    this.trayAnchor.position.set(0.26, -0.09, 0.36);
    const trayDeck = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.225, 0.19, 0.024, 10)),
      oakTrayMat,
    );
    this.trayAnchor.add(trayDeck);

    const trayRim = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.22, 0.012, 6, 10)),
      brassGoldMat,
    );
    trayRim.rotation.x = Math.PI / 2;
    trayRim.position.y = 0.012;
    this.trayAnchor.add(trayRim);

    const clocheMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffe49e,
        emissive: 0xf7c948,
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.28,
        roughness: 0.14,
        metalness: 0.35,
      }),
    );
    this.clocheDome = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.185, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
      clocheMat,
    );
    this.clocheDome.position.y = 0.016;
    const clocheKnob = new THREE.Mesh(
      this.track(new THREE.OctahedronGeometry(0.026, 0)),
      brassGoldMat,
    );
    clocheKnob.position.y = 0.195;
    this.clocheDome.add(clocheKnob);
    this.clocheDome.visible = false;
    this.trayAnchor.add(this.clocheDome);

    this.bodyTiltGroup.add(this.trayAnchor);
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  getState(): WaiterState {
    return this.state;
  }

  isBusy(): boolean {
    return this.state !== 'idle_hidden';
  }

  /**
   * Configures Palmo's exact stand position right beside the seated customer's
   * dining table and the tabletop point Palmo faces when serving the dish.
   */
  setDeliveryRoute(standPos: THREE.Vector3, tableLookPos: THREE.Vector3): void {
    this.deliveryStandPos.copy(standPos);
    this.deliveryLookPos.copy(tableLookPos);
  }

  setDeliveryTarget(pos: THREE.Vector3): void {
    this.deliveryStandPos.copy(pos);
    this.deliveryLookPos.copy(pos);
  }

  summon(): boolean {
    if (this.state !== 'idle_hidden') return false;
    this.clearCarriedDish();
    this.group.visible = true;
    this.clocheDome.visible = false;
    this.deliveredAtTable = false;
    this.bodyTiltGroup.rotation.set(0, 0, 0);
    this.trayAnchor.position.set(0.26, -0.09, 0.36);
    this.state = 'approaching';
    this.stateTimer = 0;
    return true;
  }

  private buildSafePath(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
    // If crossing between the right side (x > 0.3) and left side (x < -0.3) of the cooktop,
    // glide smoothly behind the open-air bar pergola (z ~ -2.35) so Palmo never clips the counter!
    const crossesCounter =
      (from.x > 0.25 && to.x < -0.25) || (from.x < -0.25 && to.x > 0.25);
    if (crossesCounter) {
      if (from.x > to.x) {
        return [
          new THREE.Vector3(1.85, 0, -2.35),
          new THREE.Vector3(-0.95, 0, -2.42),
          to.clone(),
        ];
      }
      return [
        new THREE.Vector3(-0.95, 0, -2.42),
        new THREE.Vector3(1.85, 0, -2.35),
        to.clone(),
      ];
    }
    return [to.clone()];
  }

  private detachCarriedDish(): THREE.Group | null {
    const dish = this.carriedDish;
    if (dish) {
      this.trayAnchor.remove(dish);
      this.carriedDish = null;
    }
    this.clocheDome.visible = false;
    return dish;
  }

  private clearCarriedDish(): void {
    this.detachCarriedDish();
  }

  private moveAlongWaypoints(dt: number, speed: number): boolean {
    if (this.routeIndex >= this.routeWaypoints.length) return true;
    const wp = this.routeWaypoints[this.routeIndex];
    const dx = wp.x - this.group.position.x;
    const dz = wp.z - this.group.position.z;
    const dist = Math.hypot(dx, dz);
    const isLast = this.routeIndex === this.routeWaypoints.length - 1;
    const arriveThreshold = isLast ? 0.08 : 0.26;

    if (dist > arriveThreshold) {
      const decel = isLast ? THREE.MathUtils.clamp(dist / 0.5, 0.35, 1.0) : 1.0;
      const step = Math.min(dist, speed * decel * dt);
      this.group.position.x += (dx / dist) * step;
      this.group.position.z += (dz / dist) * step;

      const targetYaw = Math.atan2(dx, dz);
      // Smooth angle wrap interpolation
      let deltaYaw = targetYaw - this.group.rotation.y;
      while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
      while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
      this.group.rotation.y += deltaYaw * Math.min(1, dt * 8.5);

      this.bodyTiltGroup.rotation.x = THREE.MathUtils.damp(
        this.bodyTiltGroup.rotation.x,
        0.13 * decel,
        8,
        dt,
      );
      this.bodyTiltGroup.rotation.z = Math.sin(this.elapsed * 6.5) * 0.05;
      return false;
    }

    this.routeIndex += 1;
    if (this.routeIndex >= this.routeWaypoints.length) {
      this.group.position.set(wp.x, 0, wp.z);
      return true;
    }
    return false;
  }

  update(dt: number): void {
    this.elapsed += dt;

    // Continuous lively levitation bob, gold/emerald ring spin & orbiting sparkles
    const hoverAmp = this.state === 'idle_hidden' ? 0.06 : 0.04;
    const hoverFreq = this.state === 'approaching' ? 6.0 : 2.6;
    const baseRigY = this.state === 'serving_at_table' ? 1.16 : 1.24;
    this.floatRig.position.y =
      THREE.MathUtils.damp(this.floatRig.position.y, baseRigY, 7, dt) +
      Math.sin(this.elapsed * hoverFreq) * hoverAmp * 0.35;
    this.hoverRingOuter.rotation.z = this.elapsed * 1.4;
    this.hoverRingInner.rotation.z = -this.elapsed * 2.2;

    for (let i = 0; i < this.sparkles.length; i++) {
      const a = this.elapsed * 2.1 + (i * Math.PI) / 2;
      this.sparkles[i].position.set(
        Math.cos(a) * 0.34,
        -0.18 + Math.sin(a * 2 + i) * 0.14,
        Math.sin(a) * 0.22,
      );
      this.sparkles[i].rotation.y = this.elapsed * 3;
    }

    if (this.state === 'idle_hidden') {
      const dx = this.spawnPos.x - this.group.position.x;
      const dz = this.spawnPos.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.04) {
        const step = Math.min(dist, 2.2 * dt);
        this.group.position.x += (dx / dist) * step;
        this.group.position.z += (dz / dist) * step;
      }
      const idleYaw = Math.atan2(-1.4, 0.85) + Math.sin(this.elapsed * 0.8) * 0.14;
      this.group.rotation.y = THREE.MathUtils.damp(this.group.rotation.y, idleYaw, 5, dt);
      this.bodyTiltGroup.rotation.z = Math.sin(this.elapsed * 1.9) * 0.07;
      this.bodyTiltGroup.rotation.x = THREE.MathUtils.damp(this.bodyTiltGroup.rotation.x, 0, 8, dt);
      this.trayAnchor.position.y = -0.09 + Math.sin(this.elapsed * 3.1) * 0.022;
      this.trayAnchor.position.z = THREE.MathUtils.damp(this.trayAnchor.position.z, 0.36, 8, dt);
      return;
    }

    const approachCruiseSpeed = 4.6;
    const deliverSpeed = 2.65;
    const returnSpeed = 2.85;

    if (this.state === 'approaching') {
      const dx = this.stopPos.x - this.group.position.x;
      const dz = this.stopPos.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.04) {
        const decelFactor = THREE.MathUtils.clamp(dist / 0.45, 0.35, 1.0);
        const step = Math.min(dist, approachCruiseSpeed * decelFactor * dt);
        this.group.position.x += (dx / dist) * step;
        this.group.position.z += (dz / dist) * step;
        this.group.rotation.y = Math.atan2(dx, dz);
        this.bodyTiltGroup.rotation.x = THREE.MathUtils.damp(
          this.bodyTiltGroup.rotation.x,
          0.16 * decelFactor,
          10,
          dt,
        );
        this.bodyTiltGroup.rotation.z = Math.sin(this.elapsed * 7.5) * 0.06;
      } else {
        this.group.position.copy(this.stopPos);
        this.group.rotation.y = Math.atan2(-0.85, 0.85);
        this.bodyTiltGroup.rotation.set(0, 0, 0);
        this.state = 'bowing';
        this.stateTimer = 0;
      }
    } else if (this.state === 'bowing') {
      this.stateTimer += dt;
      const bowDuration = 0.44;
      const bowPhase = Math.sin(Math.min(1, this.stateTimer / bowDuration) * Math.PI);
      this.bodyTiltGroup.rotation.x = bowPhase * 0.32;
      this.bodyTiltGroup.rotation.z = -bowPhase * 0.1;

      if (this.stateTimer >= bowDuration) {
        this.bodyTiltGroup.rotation.set(0, 0, 0);
        const result = this.callbacks.onArrivedAtPass();
        if (result.hasDish) {
          if (result.dishMesh) {
            result.dishMesh.position.set(0, 0.018, 0);
            result.dishMesh.scale.setScalar(0.92);
            this.trayAnchor.add(result.dishMesh);
            this.carriedDish = result.dishMesh;
          }
          this.clocheDome.visible = true;
        }
        this.state = 'presenting';
        this.stateTimer = 0;
      }
    } else if (this.state === 'presenting') {
      this.stateTimer += dt;
      const hasDish = Boolean(this.carriedDish || this.clocheDome.visible);
      const holdDuration = hasDish ? 0.58 : 0.48;
      const progress = Math.min(1, this.stateTimer / holdDuration);
      const liftArc = Math.sin(progress * Math.PI);

      // Proudly elevate the oak-and-brass platter before gliding to the patron's table
      this.trayAnchor.position.y = -0.09 + (hasDish ? liftArc * 0.13 : 0);
      this.bodyTiltGroup.rotation.z = Math.sin(progress * Math.PI * 2) * 0.1;

      if (this.stateTimer >= holdDuration) {
        this.trayAnchor.position.y = -0.09;
        this.bodyTiltGroup.rotation.set(0, 0, 0);
        if (hasDish) {
          this.routeWaypoints = this.buildSafePath(this.group.position, this.deliveryStandPos);
          this.routeIndex = 0;
          this.deliveredAtTable = false;
          this.state = 'serving_depart';
        } else {
          this.routeWaypoints = [this.spawnPos.clone()];
          this.routeIndex = 0;
          this.state = 'returning_empty';
        }
        this.stateTimer = 0;
      }
    } else if (this.state === 'serving_depart') {
      const arrived = this.moveAlongWaypoints(dt, deliverSpeed);
      if (arrived) {
        this.state = 'serving_at_table';
        this.stateTimer = 0;
        this.deliveredAtTable = false;
      }
    } else if (this.state === 'serving_at_table') {
      // Face right toward the seated patron & wooden dining table, lean over, and place the 3D dish!
      this.stateTimer += dt;
      const dx = this.deliveryLookPos.x - this.group.position.x;
      const dz = this.deliveryLookPos.z - this.group.position.z;
      const lookYaw = Math.atan2(dx, dz);
      let deltaYaw = lookYaw - this.group.rotation.y;
      while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
      while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
      this.group.rotation.y += deltaYaw * Math.min(1, dt * 10);

      const serveDuration = 1.15;
      const t = Math.min(1, this.stateTimer / serveDuration);

      if (t < 0.45) {
        // Lean forward gracefully over the wooden dining table and lower the platter
        const k = t / 0.45;
        this.bodyTiltGroup.rotation.x = THREE.MathUtils.lerp(0, 0.28, k);
        this.trayAnchor.position.y = THREE.MathUtils.lerp(-0.09, -0.22, k);
        this.trayAnchor.position.z = THREE.MathUtils.lerp(0.36, 0.48, k);
      } else {
        // Moment of table placement! Hand off the real 3D dish onto the patron's dining table
        if (!this.deliveredAtTable) {
          this.deliveredAtTable = true;
          const dish = this.detachCarriedDish();
          this.callbacks.onDeliverAtTable?.(dish);
        }
        // Straighten back up with a happy proud flourish while the seated patron cheers!
        const k = (t - 0.45) / 0.55;
        this.bodyTiltGroup.rotation.x = THREE.MathUtils.lerp(0.28, 0, k);
        this.bodyTiltGroup.rotation.z = Math.sin(k * Math.PI * 2) * 0.14;
        this.trayAnchor.position.y = THREE.MathUtils.lerp(-0.22, -0.09, k);
        this.trayAnchor.position.z = THREE.MathUtils.lerp(0.48, 0.36, k);
      }

      if (this.stateTimer >= serveDuration) {
        this.bodyTiltGroup.rotation.set(0, 0, 0);
        this.trayAnchor.position.set(0.26, -0.09, 0.36);
        this.callbacks.onServedComplete();
        this.routeWaypoints = this.buildSafePath(this.group.position, this.spawnPos);
        this.routeIndex = 0;
        this.state = 'returning_home';
        this.stateTimer = 0;
      }
    } else if (this.state === 'returning_home' || this.state === 'returning_empty') {
      const arrived = this.moveAlongWaypoints(dt, returnSpeed);
      if (arrived) {
        this.clearCarriedDish();
        this.state = 'idle_hidden';
        this.stateTimer = 0;
      }
    }
  }

  dispose(): void {
    this.clearCarriedDish();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
