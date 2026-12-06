import * as THREE from 'three';
import * as xb from 'xrblocks';
import type { PinchStationId } from '../game/cookingEngine';

export interface PinchStationConfig {
  id: PinchStationId;
  label: string;
  position: THREE.Vector3;
  colorHex: string;
  glowHex: string;
  hitRadius: number;
  hitHeight: number;
}

/**
 * Interactive 3D pinch-activated medieval cooktop station (Spell Runes, Brew Cauldron,
 * Clear Rune, and Brass Service Bell). Uses the exact same native WebXR Pinch / Select
 * and Direct Touch pipeline as the stone cooktop ingredients so every cooking action
 * works 100% reliably with bare-hand Pinch alone — zero fragile finger-shape poses!
 */
export class PinchStationActor extends xb.Script {
  readonly stationId: PinchStationId;
  readonly label: string;
  readonly hitCenterWorld = new THREE.Vector3();
  readonly hitRadius: number;

  private readonly onActivate: (id: PinchStationId) => void;
  private readonly visuals = new THREE.Group();
  private readonly ringMesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshStandardMaterial>;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private isHovered = false;
  private isHighlighted = false;
  private pulseProgress = 1;
  private phase = 0;
  private plaqueCanvas?: HTMLCanvasElement;
  private plaqueCtx?: CanvasRenderingContext2D;
  private plaqueTex?: THREE.CanvasTexture;
  private plaqueTitle = '';
  private plaqueSubtitle = '';
  private plaqueAccent = '#ffe066';
  private lastPlaqueKey = '';

  constructor(config: PinchStationConfig, onActivate: (id: PinchStationId) => void) {
    super();
    this.stationId = config.id;
    this.label = config.label;
    this.hitRadius = config.hitRadius;
    this.onActivate = onActivate;
    this.name = `PinchStation: ${config.label}`;
    this.position.copy(config.position);
    this.hitCenterWorld.set(
      config.position.x,
      config.position.y + config.hitHeight * 0.5,
      config.position.z,
    );
    this.phase = config.position.x * 2.3 + config.position.z * 1.7;

    const accent = new THREE.Color(config.colorHex);
    const glow = new THREE.Color(config.glowHex);

    const isPropOverlay = config.id === 'brew' || config.id === 'call-waiter';

    // Selection / readiness glow ring
    const ringInner = config.id === 'brew' ? 0.215 : config.id === 'call-waiter' ? 0.056 : 0.068;
    const ringOuter = config.id === 'brew' ? 0.248 : config.id === 'call-waiter' ? 0.078 : 0.09;
    const ringGeo = this.track(new THREE.RingGeometry(ringInner, ringOuter, 28));
    const ringMat = this.track(
      new THREE.MeshStandardMaterial({
        color: glow,
        emissive: glow,
        emissiveIntensity: isPropOverlay ? 0.45 : 0.75,
        roughness: 0.22,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isPropOverlay ? 0.65 : 0.85,
      }),
    );
    this.ringMesh = new THREE.Mesh(ringGeo, ringMat);
    this.ringMesh.rotation.x = -Math.PI / 2;
    this.ringMesh.position.y = config.id === 'brew' ? 0.302 : 0.008;
    this.add(this.ringMesh);

    if (!isPropOverlay) {
      // Medieval carved stone rune pedestal with sunburst-gold brass rim (Astroneer palette)
      const plinthMat = this.track(
        new THREE.MeshStandardMaterial({
          color: 0x564c74,
          roughness: 0.68,
          metalness: 0.12,
          flatShading: true,
        }),
      );
      const trimMat = this.track(
        new THREE.MeshStandardMaterial({
          color: 0xf7c948,
          emissive: 0xd97706,
          emissiveIntensity: 0.38,
          roughness: 0.28,
          metalness: 0.42,
          flatShading: true,
        }),
      );
      const plinth = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.062, 0.076, 0.026, 8)),
        plinthMat,
      );
      plinth.position.y = 0.013;
      plinth.receiveShadow = true;
      this.add(plinth);

      const trim = new THREE.Mesh(
        this.track(new THREE.TorusGeometry(0.064, 0.0055, 6, 8)),
        trimMat,
      );
      trim.rotation.x = Math.PI / 2;
      trim.position.y = 0.025;
      this.add(trim);

      this.buildRuneEmblem(accent, glow);
      this.visuals.position.y = 0.075;
      this.add(this.visuals);

      // Crisp readable two-line Astroneer rune plaque facing the player
      this.plaqueTitle = config.label;
      this.plaqueSubtitle = 'PINCH RUNE';
      this.plaqueAccent = config.glowHex;
      this.createPlaqueLabel(0.18, 0.045, 0.23, 0.076);
    } else if (config.id === 'brew') {
      // Prominent readable "CAULDRON" crest right above front rim of cauldron
      this.plaqueTitle = 'CAULDRON';
      this.plaqueSubtitle = 'ADD 2–3 ITEMS';
      this.plaqueAccent = '#4dd9a5';
      this.createPlaqueLabel(0.365, 0.18, 0.29, 0.092);
    } else if (config.id === 'call-waiter') {
      // Prominent readable "BELL / HANDS" crest just above the Service Bell
      this.plaqueTitle = 'BELL / HANDS';
      this.plaqueSubtitle = 'CALL PALMO';
      this.plaqueAccent = '#f7c948';
      this.createPlaqueLabel(0.155, 0.02, 0.24, 0.078);
    }

    // Generous invisible hit proxy so VR Pinch Ray & Direct Touch never miss
    const hitGeo = this.track(
      new THREE.CylinderGeometry(config.hitRadius, config.hitRadius, config.hitHeight, 14),
    );
    const hitMat = this.track(
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      }),
    );
    const hitProxy = new THREE.Mesh(hitGeo, hitMat);
    hitProxy.position.y = config.hitHeight * 0.5;
    this.add(hitProxy);
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  private buildRuneEmblem(accent: THREE.Color, glow: THREE.Color): void {
    const crystalMat = this.track(
      new THREE.MeshStandardMaterial({
        color: accent,
        emissive: glow,
        emissiveIntensity: 0.95,
        roughness: 0.2,
        metalness: 0.22,
        flatShading: true,
      }),
    );

    if (this.stationId === 'ignite') {
      // Flame spire crystal
      const core = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.032, 0.088, 6)), crystalMat);
      core.position.y = 0.015;
      const base = new THREE.Mesh(this.track(new THREE.OctahedronGeometry(0.028, 0)), crystalMat);
      base.position.y = -0.015;
      this.visuals.add(core, base);
    } else if (this.stationId === 'stir') {
      // Arcane vortex double ring + orb
      const outer = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.038, 0.007, 10, 24)), crystalMat);
      outer.rotation.x = Math.PI * 0.32;
      const inner = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.024, 0.0055, 8, 20)), crystalMat);
      inner.rotation.y = Math.PI * 0.45;
      const orb = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.014, 12, 10)), crystalMat);
      this.visuals.add(outer, inner, orb);
    } else if (this.stationId === 'enchant') {
      // Golden diamond star rune
      const gemA = new THREE.Mesh(this.track(new THREE.OctahedronGeometry(0.038, 0)), crystalMat);
      gemA.scale.set(0.85, 1.25, 0.85);
      const halo = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.044, 0.0045, 8, 22)), crystalMat);
      halo.rotation.x = Math.PI / 2;
      this.visuals.add(gemA, halo);
    } else if (this.stationId === 'clear') {
      // Crimson reset X-crest
      const barGeo = this.track(new THREE.BoxGeometry(0.068, 0.015, 0.015));
      const barA = new THREE.Mesh(barGeo, crystalMat);
      barA.rotation.z = Math.PI / 4;
      const barB = new THREE.Mesh(barGeo, crystalMat);
      barB.rotation.z = -Math.PI / 4;
      this.visuals.add(barA, barB);
    }
  }

  private createPlaqueLabel(y: number, zOffset: number, width: number, height: number): void {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 172;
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
    const plane = new THREE.Mesh(this.track(new THREE.PlaneGeometry(width, height)), mat);
    plane.position.set(0, y, zOffset);
    plane.rotation.x = -0.22;
    plane.xb = { pointerEvents: 'none' };
    this.add(plane);
    this.redrawPlaque();
  }

  private redrawPlaque(): void {
    if (!this.plaqueCtx || !this.plaqueCanvas || !this.plaqueTex) return;
    const key = `${this.plaqueTitle}|${this.plaqueSubtitle}|${this.plaqueAccent}|${this.isHighlighted}|${this.isHovered}`;
    if (key === this.lastPlaqueKey) return;
    this.lastPlaqueKey = key;

    const ctx = this.plaqueCtx;
    const W = this.plaqueCanvas.width;
    const H = this.plaqueCanvas.height;
    ctx.clearRect(0, 0, W, H);

    const bg = this.isHighlighted
      ? 'rgba(32, 26, 64, 0.97)'
      : this.isHovered
        ? 'rgba(42, 34, 82, 0.96)'
        : 'rgba(22, 18, 44, 0.94)';

    ctx.fillStyle = bg;
    ctx.strokeStyle = this.isHovered ? '#ffffff' : this.plaqueAccent;
    ctx.lineWidth = this.isHighlighted || this.isHovered ? 8 : 5.5;
    ctx.beginPath();
    ctx.roundRect(6, 6, W - 12, H - 12, 24);
    ctx.fill();
    ctx.stroke();

    // Primary station title
    ctx.fillStyle = '#fff9ec';
    ctx.font = 'bold 46px "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.plaqueTitle, W * 0.5, 58);

    // Subtle divider
    ctx.strokeStyle = 'rgba(255, 248, 231, 0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(28, 98);
    ctx.lineTo(W - 28, 98);
    ctx.stroke();

    // Dynamic status / change subtitle
    ctx.fillStyle = this.plaqueAccent;
    ctx.font = 'bold 33px "Segoe UI", Roboto, sans-serif';
    ctx.fillText(this.plaqueSubtitle, W * 0.5, 134);

    this.plaqueTex.needsUpdate = true;
  }

  setStatusText(title: string, subtitle: string, accentHex?: string): void {
    this.plaqueTitle = title;
    this.plaqueSubtitle = subtitle;
    if (accentHex) {
      this.plaqueAccent = accentHex;
    }
    this.redrawPlaque();
  }

  setHighlighted(highlighted: boolean): void {
    if (this.isHighlighted === highlighted) return;
    this.isHighlighted = highlighted;
    this.redrawPlaque();
  }

  triggerPulse(): void {
    this.pulseProgress = 0;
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
    this.triggerPulse();
    this.onActivate(this.stationId);
  }

  updateStation(dt: number, elapsed: number): void {
    if (this.pulseProgress < 1) {
      this.pulseProgress = Math.min(1, this.pulseProgress + dt * 3.8);
    }
    const bounce = Math.sin(this.pulseProgress * Math.PI) * 0.045;

    if (this.visuals.children.length > 0) {
      const hoverLift = this.isHovered ? 0.022 : 0;
      const idleBob = Math.sin(elapsed * 2.5 + this.phase) * 0.008;
      this.visuals.position.y = 0.075 + idleBob + hoverLift + bounce;
      this.visuals.rotation.y += dt * (this.isHighlighted ? 2.2 : this.isHovered ? 1.5 : 0.7);
      const targetScale = this.isHovered ? 1.15 : this.isHighlighted ? 1.08 : 1.0;
      const s = THREE.MathUtils.damp(this.visuals.scale.x, targetScale, 10, dt);
      this.visuals.scale.setScalar(s);
    }

    const ringMat = this.ringMesh.material;
    const pulseWave = this.isHighlighted ? 0.5 + 0.5 * Math.sin(elapsed * 5.2) : 0;
    const targetEmissive = this.isHovered
      ? 2.2
      : this.isHighlighted
        ? 1.45 + pulseWave * 1.1
        : this.stationId === 'brew' || this.stationId === 'call-waiter'
          ? 0.3
          : 0.65;
    ringMat.emissiveIntensity = THREE.MathUtils.damp(ringMat.emissiveIntensity, targetEmissive, 10, dt);
    ringMat.opacity = this.isHovered
      ? 0.96
      : this.isHighlighted
        ? 0.8 + pulseWave * 0.2
        : this.stationId === 'brew' || this.stationId === 'call-waiter'
          ? 0.42
          : 0.78;
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
