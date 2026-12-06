import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';
import { SoundEngine } from '../audio/soundEngine';
import {
  VoiceHandsListener,
  type VoiceCommandType,
  type VoiceEngineMode,
  type VoiceStatus,
} from '../audio/voiceHandsListener';
import {
  ALL_INGREDIENTS,
  CookingEngine,
  VR_GESTURE_SCHEMATIC,
  buildOrderDirections,
  clampPitchAngle,
  getIngredientById,
  getRecipeById,
  type IngredientId,
  type PinchStationId,
  type SpellId,
  type VRGestureId,
} from '../game/cookingEngine';
import { HudOverlay } from '../ui/HudOverlay';
import { HandGestureTutorial } from '../xr/HandGestureTutorial';
import { RealHandTracker, type HandTrackingStatus } from '../xr/RealHandTracker';
import type { HandSide } from '../xr/handGestureClassifier';
import { CustomerNPCManager } from './CustomerNPCs';
import { WhimsicalIngredientActor, buildPlatedDishMesh } from './IngredientBuilder';
import { MagicParticles } from './MagicParticles';
import { buildMedievalKitchen, type KitchenHandles } from './MedievalKitchen';
import { PinchStationActor, type PinchStationConfig } from './PinchStationActor';
import { WaiterCharacter } from './WaiterCharacter';

const COOKTOP_Y = 0.92;
export const INGREDIENT_POSITIONS: Record<IngredientId, THREE.Vector3> = {
  griffin_wing: new THREE.Vector3(-1.1, COOKTOP_Y, -0.64),
  kraken_cutlet: new THREE.Vector3(-0.56, COOKTOP_Y, -0.58),
  moonmilk_cheese: new THREE.Vector3(0.0, COOKTOP_Y, -0.55),
  glowcap_egg: new THREE.Vector3(0.56, COOKTOP_Y, -0.58),
  drake_drumstick: new THREE.Vector3(1.1, COOKTOP_Y, -0.64),
  phoenix_spice: new THREE.Vector3(-1.24, COOKTOP_Y, -1.24),
  celestial_dew: new THREE.Vector3(0.44, COOKTOP_Y, -1.54),
};

export const PINCH_STATION_CONFIGS: readonly PinchStationConfig[] = [
  {
    id: 'ignite',
    label: 'IGNIS',
    position: new THREE.Vector3(-0.62, COOKTOP_Y, -1.12),
    colorHex: '#ff6b2b',
    glowHex: '#ff9f1c',
    hitRadius: 0.11,
    hitHeight: 0.21,
  },
  {
    id: 'stir',
    label: 'SWIRL',
    position: new THREE.Vector3(-0.34, COOKTOP_Y, -1.52),
    colorHex: '#38bdf8',
    glowHex: '#7dd3fc',
    hitRadius: 0.11,
    hitHeight: 0.21,
  },
  {
    id: 'enchant',
    label: 'GLAZE',
    position: new THREE.Vector3(0.62, COOKTOP_Y, -1.12),
    colorHex: '#eab308',
    glowHex: '#fde047',
    hitRadius: 0.11,
    hitHeight: 0.21,
  },
  {
    id: 'clear',
    label: 'CLEAR',
    position: new THREE.Vector3(-0.84, COOKTOP_Y, -1.52),
    colorHex: '#ef4444',
    glowHex: '#fca5a5',
    hitRadius: 0.105,
    hitHeight: 0.2,
  },
  {
    id: 'brew',
    label: 'CAULDRON MONSTER',
    position: new THREE.Vector3(0.0, COOKTOP_Y, -1.16),
    colorHex: '#a855f7',
    glowHex: '#d8b4fe',
    hitRadius: 0.25,
    hitHeight: 0.36,
  },
  {
    id: 'call-waiter',
    label: 'SERVICE BELL',
    position: new THREE.Vector3(1.34, COOKTOP_Y, -1.08),
    colorHex: '#d9a84e',
    glowHex: '#ffe066',
    hitRadius: 0.12,
    hitHeight: 0.18,
  },
];

const _targetLiquidColor = new THREE.Color(0x7c3aed);
const _tempColor = new THREE.Color();
const _dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(COOKTOP_Y + 0.24));
const _dragRaycaster = new THREE.Raycaster();
const _dragRay = new THREE.Ray();
const _pointerNdc = new THREE.Vector2();
const _dragHitPos = new THREE.Vector3();
const _ctrlOrigin = new THREE.Vector3();
const _ctrlDir = new THREE.Vector3();
const _ctrlQuat = new THREE.Quaternion();

const CAULDRON_DROP_RADIUS = 0.46;
const DRAG_MOVE_THRESHOLD = 0.08;

interface ActiveIngredientDrag {
  id: IngredientId;
  sourceKind: 'pointer' | 'xr-select' | 'real-hand';
  pointerId?: number;
  controller?: xb.Controller;
  handSide?: HandSide;
  startPos: THREE.Vector3;
  currentPos: THREE.Vector3;
  maxMovedDist: number;
  overCauldron: boolean;
  startedAt: number;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class CookingGameScene extends xb.Script {
  private readonly engine = new CookingEngine();
  private readonly sound = new SoundEngine();
  private readonly ingredientActors = new Map<IngredientId, WhimsicalIngredientActor>();
  private readonly pinchStations = new Map<PinchStationId, PinchStationActor>();
  private readonly particles = new MagicParticles();

  private kitchen!: KitchenHandles;
  private customers!: CustomerNPCManager;
  private waiter!: WaiterCharacter;
  private activeDeliveryPatron: string | null = null;
  private hud!: HudOverlay;

  private platedDishMesh: THREE.Group | null = null;
  private hearthPointLight!: THREE.PointLight;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  // World-Space Spatial UI (XR Blocks UICard / UIButton / UIScrollView)
  // Left-flank enlarged Order Request Directions Card (current ordered food only)
  private orderCard!: xb.UICard;
  private orderDishTitleText!: xb.UIText;
  private orderPatronText!: xb.UIText;
  private orderDirectionsText!: xb.UIText;

  // Right-flank VR Kitchen Controls & Clickable Voice Card
  private vrControlsCard!: xb.UICard;
  private vrHandsStatusText!: xb.UIText;
  private vrStatusText!: xb.UIText;
  private spatialVoiceBtn!: xb.UIButton;
  private spatialBrewBtn!: xb.UIButton;
  private spatialWaiterBtn!: xb.UIButton;
  private spatialGuideBtn!: xb.UIButton;
  private guideCard!: xb.UICard;
  private guideRareText!: xb.UIText;

  // Center-above-cauldron Live Status & Latest-Change Readout Card (non-blocking, high-contrast)
  private cauldronReadoutCard!: xb.UICard;
  private cauldronSummaryText!: xb.UIText;
  private cauldronChangeText!: xb.UIText;
  private transientChangeMessage: string | null = null;
  private transientChangeUntil = 0;
  private lastWaiterState = 'idle_hidden';

  // Direct WebXR Real-Hand Registration & 1-At-A-Time Pinch + Neutral Rest Pipeline
  private realHandTracker!: RealHandTracker;
  private gestureTutorial!: HandGestureTutorial;
  private tutorialActive = false;
  private lastHandStatusKey = '';
  private readonly rayToTarget = new THREE.Vector3();

  // Vision Panning State (VR headset tracks natively; desktop simulator pans smoothly up/down & left/right)
  private targetPitch = -0.14;
  private currentPitch = -0.14;
  private targetYaw = 0;
  private currentYaw = 0;
  private panAnimationActive = false;
  private readonly heldKeys = new Set<string>();
  private draggingLook = false;
  private lastDragX = 0;
  private lastDragY = 0;

  // Dual-tier VR + Desktop Voice Command Listener ("Hands")
  private voiceListener!: VoiceHandsListener;
  private voiceBaseLabel = 'Enable Voice "Hands"';
  private lastVoiceBarStr = '';
  private elapsed = 0;
  private sessionActive = false;

  // Active Ingredient Drag-and-Drop State (Mouse + XR Controller + Bare-Hand Pinch)
  private activeDrag: ActiveIngredientDrag | null = null;
  private readonly ingredientHitProxies: THREE.Mesh[] = [];

  // Bound event listeners for clean disposal
  private readonly boundKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
  private readonly boundKeyUp = (e: KeyboardEvent) => this.handleKeyUp(e);
  private readonly onPointerDownLook = (e: PointerEvent) => this.handlePointerDown(e);
  private readonly onPointerMoveLook = (e: PointerEvent) => this.handlePointerMove(e);
  private readonly onPointerUpLook = (e: PointerEvent) => this.handlePointerUp(e);
  private readonly onWindowBlur = () => {
    this.heldKeys.clear();
    this.draggingLook = false;
    this.cancelActiveDrag();
  };

  init(): void {
    const renderer = xb.core.renderer;
    const scene = xb.core.scene;
    const isSoftwareGl = detectSoftwareWebGL();

    // Configure PBR Color Pipeline & Studio Environment Reflections
    if (renderer && 'toneMapping' in renderer) {
      const webglRenderer = renderer as THREE.WebGLRenderer;
      webglRenderer.outputColorSpace = THREE.SRGBColorSpace;
      webglRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      webglRenderer.toneMappingExposure = 1.12;
      webglRenderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      webglRenderer.shadowMap.enabled = !isSoftwareGl;
      webglRenderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const pmrem = new THREE.PMREMGenerator(webglRenderer);
      this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = this.envRenderTarget.texture;
      pmrem.dispose();
    }

    // Vibrant Astroneer sunset-rose open sky atmosphere & soft horizon haze
    scene.background = new THREE.Color(0xc96888);
    scene.fog = new THREE.FogExp2(0xc46989, 0.015);

    // Astroneer Warm Sunset + Plum-Violet Bounce + Cyan Rim Lighting Rig
    const hemi = new THREE.HemisphereLight(0xffdcb8, 0x6b4292, 1.38);
    this.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe4bc, 2.15);
    keyLight.position.set(2.4, 4.6, 2.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.add(keyLight);

    // Warm Coral-Orange Hearth Core Light under the Purple Cauldron Monster
    this.hearthPointLight = new THREE.PointLight(0xff893d, 3.0, 5.8, 1.7);
    this.hearthPointLight.position.set(0, 0.72, -0.82);
    this.add(this.hearthPointLight);

    // Overhead Warm Wax-Candle Chandelier Fill
    const chandelierLight = new THREE.PointLight(0xffcb74, 1.85, 7.6, 1.65);
    chandelierLight.position.set(0, 2.75, -1.05);
    this.add(chandelierLight);

    // Warm Magenta Sunset Rim from the Astroneer sky horizon
    const horizonRim = new THREE.PointLight(0xff7aa8, 1.35, 8.5, 1.6);
    horizonRim.position.set(-2.6, 2.1, -3.2);
    this.add(horizonRim);

    // Build Medieval Kitchen & Stone Cooktop
    const maxAniso =
      renderer && 'capabilities' in renderer
        ? (renderer as THREE.WebGLRenderer).capabilities.getMaxAnisotropy()
        : 4;
    this.kitchen = buildMedievalKitchen(maxAniso);
    this.add(this.kitchen.group);

    // Build 5 Base Whimsical Ingredients + 2 Rare Unlockable Ingredients on the Stone Cooktop
    for (const def of ALL_INGREDIENTS) {
      const pos = INGREDIENT_POSITIONS[def.id];
      const actor = new WhimsicalIngredientActor(def, pos, (id, event) => {
        this.handleIngredientObjectSelectStart(id, event);
      });
      this.ingredientActors.set(def.id, actor);
      this.ingredientHitProxies.push(actor.getHitProxy());
      this.add(actor);
    }

    // Build Pinch-Activated 3D Cooktop Runes (Ignis, Swirl, Glaze, Clear), Brew Cauldron & Service Bell
    for (const cfg of PINCH_STATION_CONFIGS) {
      const station = new PinchStationActor(cfg, (id) => {
        if (!this.realHandTracker?.tryAcquireSingleAction()) return;
        this.handlePinchStation(id);
      });
      this.pinchStations.set(cfg.id, station);
      this.add(station);
    }

    // Build Pooled Magical Particle System
    this.add(this.particles.mesh);

    // Build Seated Medieval Fantasy Tavern Patron NPCs at Wooden Dining Tables
    this.customers = new CustomerNPCManager();
    this.add(this.customers.group);

    // Build Floating Green One-Eyed Hand Monster Tavern Server (Palmo)
    this.waiter = new WaiterCharacter(
      this.kitchen.waiterSpawnPos,
      this.kitchen.waiterStopPos,
      {
        onArrivedAtPass: () => this.handleWaiterAtPass(),
        onDeliverAtTable: (dishMesh) => this.handleWaiterDeliverAtTable(dishMesh),
        onServedComplete: () => this.handleWaiterFinishedServing(),
      },
    );
    this.add(this.waiter.group);

    // Build Direct WebXR Real-Hand Tracker & Articulated Alchemist Hands (1-At-A-Time Pinch + Drag & Drop!)
    this.realHandTracker = new RealHandTracker({
      onPinchAction: (side, pinchPoint, aimOrigin, aimDir) =>
        this.handleRealHandPinch(side, pinchPoint, aimOrigin, aimDir),
      onPinchMove: (side, pinchPoint, aimOrigin, aimDir) =>
        this.handleRealHandPinchMove(side, pinchPoint, aimOrigin, aimDir),
      onPinchEnd: (side) => this.handleRealHandPinchEnd(side),
    });
    this.add(this.realHandTracker.group);

    // Build XR Blocks World-Space Spatial UI Cards
    this.buildSpatialUI();

    // Build Pre-Game Pinch & Cooktop Schematic Tutorial
    this.gestureTutorial = new HandGestureTutorial({
      onStartGame: () => this.finishTutorialAndStartGame(),
      onPoseMatched: () => this.sound.playUnlockRare(),
    });
    this.add(this.gestureTutorial.group);

    // Build Accessible 2D Medieval HUD Overlay & Grimoire Modal
    this.hud = new HudOverlay({
      onSelectIngredient: (id) => this.handleSelectIngredient(id),
      onCastSpell: (spell) => this.handleCastSpell(spell),
      onBrew: () => this.handleBrew(),
      onClear: () => this.handleClearCauldron(),
      onCallWaiter: () => this.handleCallWaiter('button'),
      onToggleGuide: (open) => this.toggleGuide(open),
      onPanPitch: (delta) => this.panPitch(delta),
      onResetView: () => this.resetView(),
      onToggleMic: () => this.toggleVoiceListening(),
      onToggleMute: () => this.toggleMute(),
    });

    // Initialize Dual-Tier Voice Listener (Web Speech API + Universal VR Mic Fallback)
    this.voiceListener = new VoiceHandsListener({
      onStatusChange: (status, detail, mode) => this.handleVoiceStatusChange(status, detail, mode),
      onCommand: (cmd, heardText, mode) => this.handleVoiceCommand(cmd, heardText, mode),
      onAudioLevel: (level) => this.handleVoiceAudioLevel(level),
    });

    // Attach desktop look-around, drag-and-drop & keyboard controls
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('pointerdown', this.onPointerDownLook);
    window.addEventListener('pointermove', this.onPointerMoveLook);
    window.addEventListener('pointerup', this.onPointerUpLook);
    window.addEventListener('pointercancel', this.onPointerUpLook);
    window.addEventListener('blur', this.onWindowBlur);

    this.syncUI();
  }

  private buildSpatialUI(): void {
    // 1. Enlarged Left-Flank Floating Window — Streamlined Order Request Directions + VR Hand Gesture Schematic
    this.orderDishTitleText = new xb.UIText({
      text: 'Moonmilk Astral Fondue',
      style: {
        fontSize: 38,
        fontWeight: 'bold',
        lineHeight: 1.15,
        color: '#fff9ee',
        textAlign: 'left',
      },
    });

    this.orderPatronText = new xb.UIText({
      text: 'Lady Isolde  ·  +45 Cr Bonus',
      style: {
        fontSize: 23,
        fontWeight: 'bold',
        lineHeight: 1.25,
        color: '#38e8ff',
        textAlign: 'left',
      },
    });

    this.orderDirectionsText = new xb.UIText({
      text: '1. DRAG INTO MONSTER:  ○ Moonmilk  +  ○ Glowcap Egg',
      style: {
        fontSize: 25,
        fontWeight: 'bold',
        lineHeight: 1.5,
        color: '#ffffff',
        textAlign: 'left',
        whiteSpace: 'pre-line',
        width: '100%',
      },
    });

    const gestureTiles = VR_GESTURE_SCHEMATIC.slice(0, 6);
    const gestureRows: xb.UIPanel[] = [];
    for (let i = 0; i < gestureTiles.length; i += 2) {
      const left = gestureTiles[i];
      const right = gestureTiles[i + 1];
      const rowChildren = [left, right]
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .map(
          (item) =>
            new xb.UIPanel({
              style: {
                flexGrow: 1,
                flexBasis: 0,
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingTop: 8,
                paddingBottom: 8,
                paddingLeft: 12,
                paddingRight: 12,
                borderRadius: 10,
                backgroundColor: 'rgba(38, 31, 82, 0.94)',
                borderColor: 'rgba(56, 232, 255, 0.45)',
                borderWidth: 1.5,
              },
              children: [
                new xb.UIText({
                  text: item.pose,
                  style: {
                    fontSize: 19,
                    fontWeight: 'bold',
                    color: '#f7c948',
                    textAlign: 'left',
                  },
                }),
                new xb.UIText({
                  text: item.action,
                  style: {
                    fontSize: 19,
                    fontWeight: 'bold',
                    color: '#ffffff',
                    textAlign: 'right',
                  },
                }),
              ],
            }),
        );

      gestureRows.push(
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 10 },
          children: rowChildren,
        }),
      );
    }

    const gestureSchematicBox = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'column',
        gap: 8,
        padding: 14,
        borderRadius: 14,
        backgroundColor: 'rgba(26, 21, 58, 0.95)',
        borderColor: 'rgba(56, 232, 255, 0.5)',
        borderWidth: 1.5,
      },
      children: [
        new xb.UIText({
          text: 'VR PINCH & COOKTOP CONTROLS (NO CONTROLLERS)',
          style: {
            fontSize: 18,
            fontWeight: 'bold',
            color: '#f7c948',
            textAlign: 'left',
          },
        }),
        ...gestureRows,
        new xb.UIText({
          text: 'SAY "HANDS" or PINCH BELL  →  Summon Palmo (Hand Server)',
          style: {
            fontSize: 20,
            fontWeight: 'bold',
            color: '#6ee7b7',
            textAlign: 'center',
            width: '100%',
          },
        }),
      ],
    });

    this.orderCard = new xb.UICard({
      size: { width: 1.06, height: 'auto' },
      pixelSize: 0.00145,
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 12,
        padding: 22,
        backgroundColor: 'rgba(20, 16, 44, 0.96)',
        borderColor: '#38e8ff',
        borderWidth: 2.5,
        borderRadius: 20,
      },
      children: [
        new xb.UIText({
          text: 'CURRENT ORDER DIRECTIONS',
          style: {
            fontSize: 19,
            fontWeight: 'bold',
            color: '#f7c948',
            textAlign: 'left',
          },
        }),
        this.orderDishTitleText,
        this.orderPatronText,
        new xb.UIPanel({
          style: {
            width: '100%',
            padding: 16,
            borderRadius: 14,
            backgroundColor: 'rgba(34, 28, 74, 0.95)',
            borderColor: 'rgba(247, 201, 72, 0.55)',
            borderWidth: 1.5,
          },
          children: [this.orderDirectionsText],
        }),
        gestureSchematicBox,
      ],
    });
    this.orderCard.name = 'Order Request Directions Card';
    this.orderCard.position.set(-1.38, 1.56, -1.16);
    this.orderCard.rotation.y = 0.34;
    this.add(this.orderCard);

    // 2. Right-Flank VR Kitchen Controls & Clickable Voice "Hands" Card
    const darkBtnStyle = {
      flexGrow: 1,
      backgroundColor: '#2a3472',
      color: '#f4f7ff',
      borderColor: '#5c7cfa',
      borderWidth: 1.5,
      fontSize: 18,
      ':hover': { backgroundColor: '#3b4899' },
    };

    const goldBtnStyle = {
      width: '100%' as const,
      backgroundColor: '#f7c948',
      color: '#191432',
      borderColor: '#fff2b2',
      borderWidth: 1.5,
      fontSize: 18,
      ':hover': { backgroundColor: '#ffd866' },
    };

    this.spatialVoiceBtn = new xb.UIButton({
      label: 'Enable Voice "Hands"',
      icon: 'mic',
      ariaLabel: 'Toggle Voice Recognition for Hands in VR',
      style: {
        width: '100%',
        backgroundColor: '#2a3472',
        color: '#f4f7ff',
        borderColor: '#38e8ff',
        borderWidth: 2,
        fontSize: 19,
        fontWeight: 'bold',
        ':hover': { backgroundColor: '#3b4899' },
      },
      onClick: () => this.toggleVoiceListening(),
    });

    this.spatialBrewBtn = new xb.UIButton({
      label: 'Brew Dish',
      icon: 'science',
      style: {
        ...darkBtnStyle,
        backgroundColor: '#7c3aed',
        color: '#ffffff',
        borderColor: '#e9d5ff',
        ':hover': { backgroundColor: '#9333ea' },
      },
      onClick: () => {
        if (!this.realHandTracker?.tryAcquireSingleAction()) return;
        this.handleBrew();
      },
    });

    this.spatialWaiterBtn = new xb.UIButton({
      label: 'Say "Hands!"',
      icon: 'room_service',
      style: {
        ...darkBtnStyle,
        backgroundColor: '#147a55',
        color: '#ecfdf5',
        borderColor: '#6ee7b7',
        ':hover': { backgroundColor: '#1aa36f' },
      },
      onClick: () => {
        if (!this.realHandTracker?.tryAcquireSingleAction()) return;
        this.handleCallWaiter('spatial');
      },
    });

    this.spatialGuideBtn = new xb.UIButton({
      label: 'Grimoire Guide',
      icon: 'menu_book',
      style: goldBtnStyle,
      onClick: () => this.toggleGuide(),
    });

    this.vrHandsStatusText = new xb.UIText({
      text: 'HANDS: Neutral Rest (Pinch 1 item at a time)',
      style: {
        fontSize: 20,
        fontWeight: 'bold',
        lineHeight: 1.3,
        color: '#f7c948',
        textAlign: 'center',
        width: '100%',
      },
    });

    this.vrStatusText = new xb.UIText({
      text: 'Say "Hands" aloud or pinch Voice above.',
      style: {
        fontSize: 17,
        fontWeight: 'bold',
        lineHeight: 1.32,
        color: '#e6eeff',
        textAlign: 'center',
        width: '100%',
      },
    });

    this.vrControlsCard = new xb.UICard({
      size: { width: 0.8, height: 'auto' },
      pixelSize: 0.00135,
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 10,
        padding: 18,
        backgroundColor: 'rgba(20, 16, 44, 0.96)',
        borderColor: '#38e8ff',
        borderWidth: 2,
        borderRadius: 18,
      },
      children: [
        new xb.UIText({
          text: 'KITCHEN & VOICE',
          style: { fontSize: 21, fontWeight: 'bold', color: '#f7c948', textAlign: 'center', width: '100%' },
        }),
        new xb.UIPanel({
          style: {
            width: '100%',
            paddingTop: 8,
            paddingBottom: 8,
            paddingLeft: 12,
            paddingRight: 12,
            borderRadius: 10,
            backgroundColor: 'rgba(34, 28, 74, 0.95)',
            borderColor: 'rgba(56, 232, 255, 0.5)',
            borderWidth: 1.5,
          },
          children: [this.vrHandsStatusText],
        }),
        this.spatialVoiceBtn,
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [
            new xb.UIButton({
              label: 'Ignis',
              style: darkBtnStyle,
              onClick: () => {
                if (!this.realHandTracker?.tryAcquireSingleAction()) return;
                this.handleCastSpell('ignite');
              },
            }),
            new xb.UIButton({
              label: 'Swirl',
              style: darkBtnStyle,
              onClick: () => {
                if (!this.realHandTracker?.tryAcquireSingleAction()) return;
                this.handleCastSpell('stir');
              },
            }),
            new xb.UIButton({
              label: 'Glaze',
              style: darkBtnStyle,
              onClick: () => {
                if (!this.realHandTracker?.tryAcquireSingleAction()) return;
                this.handleCastSpell('enchant');
              },
            }),
          ],
        }),
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [this.spatialBrewBtn, this.spatialWaiterBtn],
        }),
        this.spatialGuideBtn,
        this.vrStatusText,
      ],
    });
    this.vrControlsCard.name = 'VR Kitchen & Voice Controls';
    this.vrControlsCard.position.set(1.38, 1.76, -1.16);
    this.vrControlsCard.rotation.y = -0.34;
    this.add(this.vrControlsCard);

    // 2b. High-Contrast World-Space Live Cauldron & Latest-Change Banner directly above the hearth
    this.cauldronSummaryText = new xb.UIText({
      text: 'CAULDRON (0/3): Empty  ·  HEAT: Warm  ·  POTENCY: 100%',
      pointerEvents: 'none',
      style: {
        fontSize: 22,
        fontWeight: 'bold',
        lineHeight: 1.25,
        color: '#38e8ff',
        textAlign: 'center',
        width: '100%',
      },
    });

    this.cauldronChangeText = new xb.UIText({
      text: 'Drag & drop 2–3 ingredients into the Purple Cauldron Monster to begin.',
      pointerEvents: 'none',
      style: {
        fontSize: 27,
        fontWeight: 'bold',
        lineHeight: 1.25,
        color: '#ffffff',
        textAlign: 'center',
        width: '100%',
      },
    });

    this.cauldronReadoutCard = new xb.UICard({
      size: { width: 1.18, height: 'auto' },
      pixelSize: 0.00138,
      pointerEvents: 'none',
      style: {
        flexDirection: 'column',
        alignItems: 'center',
        gap: 6,
        paddingTop: 12,
        paddingBottom: 12,
        paddingLeft: 18,
        paddingRight: 18,
        backgroundColor: 'rgba(20, 16, 44, 0.95)',
        borderColor: '#38e8ff',
        borderWidth: 2.5,
        borderRadius: 16,
      },
      children: [this.cauldronSummaryText, this.cauldronChangeText],
    });
    this.cauldronReadoutCard.name = 'Live Cauldron Change Readout';
    this.cauldronReadoutCard.position.set(0, 1.78, -1.5);
    this.add(this.cauldronReadoutCard);

    // 3. Expandable World-Space Grimoire Instructions Card
    this.guideRareText = new xb.UIText({
      text: '• Phoenix Feather Spice [LOCKED]: Brew 2 dishes OR cast Ignis + Ember-Scale Drumstick.\n• Celestial Dewdrop [LOCKED]: Say "Hands!" to serve 1 dish OR reach 180 Crowns.',
      style: {
        fontSize: 17,
        lineHeight: 1.4,
        color: '#f7c948',
        whiteSpace: 'pre-line',
      },
    });

    const guideScroll = new xb.UIScrollView({
      ariaLabel: 'Grimoire Cooking Guide',
      style: { flexGrow: 1, flexBasis: 0, minHeight: 240, gap: 14 },
      children: [
        new xb.UIText({
          text: 'VR DRAG, PINCH & COOKTOP CONTROLS (CONTROLLERS OPTIONAL)\n• DRAG & DROP INGREDIENT: Feed the Purple Cauldron Monster (or quick tap to toggle)\n• PINCH IGNIS RUNE: Ignis Hearth (+15% / +35%)\n• PINCH SWIRL RUNE: Arcane Swirl (3× +18%)\n• PINCH GLAZE RUNE: Rune Glaze (+30%)\n• PINCH CAULDRON MONSTER: Brew Dish  |  PINCH CLEAR RUNE: Reset\n• SAY "HANDS" or PINCH BELL: Summon Palmo the Floating Hand Server',
          style: {
            fontSize: 20,
            fontWeight: 'bold',
            lineHeight: 1.45,
            color: '#ffffff',
            whiteSpace: 'pre-line',
          },
        }),
        new xb.UIText({
          text: 'UNLOCKING RARE INGREDIENTS',
          style: { fontSize: 21, fontWeight: 'bold', color: '#38e8ff' },
        }),
        this.guideRareText,
      ],
    });

    this.guideCard = new xb.UICard({
      size: { width: 0.78, height: 0.72 },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 12,
        padding: 20,
        backgroundColor: 'rgba(22, 18, 48, 0.97)',
        borderColor: '#38e8ff',
        borderWidth: 2,
        borderRadius: 18,
      },
      children: [
        new xb.UIText({
          text: "ALCHEMIST'S GRIMOIRE",
          style: { fontSize: 24, fontWeight: 'bold', color: '#f7c948', textAlign: 'center' },
        }),
        guideScroll,
        new xb.UIButton({
          label: 'Close Guide',
          icon: 'close',
          style: { width: '100%' },
          onClick: () => this.toggleGuide(false),
        }),
      ],
    });
    this.guideCard.name = 'Grimoire Instructions Card';
    this.guideCard.position.set(0, 1.68, -0.96);
    this.guideCard.rotation.y = 0;
    this.guideCard.visible = false;
    this.add(this.guideCard);
  }

  onSimulatorStarted(): void {
    this.enterActiveSession();
  }

  onXRSessionStarted(): void {
    this.enterActiveSession();
  }

  private enterActiveSession(): void {
    this.sessionActive = true;

    // Position the camera cleanly in front of the widened stone cooktop on simulator start
    const camera = xb.core.camera;
    if (camera && !xb.core.renderer?.xr?.isPresenting) {
      camera.position.set(0, 1.58, 0.52);
      camera.rotation.order = 'YXZ';
      this.targetPitch = -0.14;
      this.currentPitch = -0.14;
      this.targetYaw = 0;
      this.currentYaw = 0;
      camera.rotation.set(this.currentPitch, this.currentYaw, 0);
    }

    // Show Hand Gesture Schematic Tutorial ahead of starting the game without altering gameplay UI
    this.tutorialActive = true;
    document.body.dataset.state = 'tutorial';
    this.orderCard.visible = false;
    this.vrControlsCard.visible = false;
    this.cauldronReadoutCard.visible = false;
    this.guideCard.visible = false;
    this.particles.mesh.visible = false;
    this.hud.setVisible(false);
    this.gestureTutorial.show();
    this.syncUI();
  }

  private finishTutorialAndStartGame(): void {
    if (!this.tutorialActive) return;
    this.tutorialActive = false;
    this.gestureTutorial.hide();

    // Reveal the gameplay interface
    this.orderCard.visible = true;
    this.vrControlsCard.visible = true;
    this.cauldronReadoutCard.visible = true;
    this.particles.mesh.visible = true;
    this.hud.setVisible(true);
    document.body.dataset.state = 'playing';

    // Start listening automatically (falls back cleanly to universal VR Mic when Web Speech API is absent)
    void this.voiceListener.start({ userInitiated: false });
    this.syncUI();
  }

  private handlePinchStation(id: PinchStationId): void {
    if (this.tutorialActive) return;
    this.pinchStations.get(id)?.triggerPulse();
    if (id === 'ignite') {
      this.showStatusBanner('Pinched Ignis Rune — Casting Ignis Hearth!', 2200);
      this.handleCastSpell('ignite');
    } else if (id === 'stir') {
      this.showStatusBanner('Pinched Swirl Rune — Casting Arcane Swirl!', 2200);
      this.handleCastSpell('stir');
    } else if (id === 'enchant') {
      this.showStatusBanner('Pinched Glaze Rune — Casting Rune Glaze!', 2200);
      this.handleCastSpell('enchant');
    } else if (id === 'brew') {
      this.handleBrew();
    } else if (id === 'clear') {
      this.showStatusBanner('Pinched Clear Rune — Cauldron Emptied!', 2000);
      this.handleClearCauldron();
    } else if (id === 'call-waiter') {
      this.handleCallWaiter('bell');
    }
  }

  private handleRealHandPinch(
    side: HandSide,
    pinchPoint: THREE.Vector3,
    aimOrigin: THREE.Vector3,
    aimDir: THREE.Vector3,
  ): void {
    if (this.tutorialActive) return;

    // 1. Direct proximity pinch on any cooktop ingredient OR pinch station (within generous radius)
    let bestHit:
      | { kind: 'ingredient'; id: IngredientId; dist: number }
      | { kind: 'station'; id: PinchStationId; dist: number }
      | null = null;

    for (const def of ALL_INGREDIENTS) {
      if (!this.engine.isIngredientUnlocked(def.id)) continue;
      const d = pinchPoint.distanceTo(INGREDIENT_POSITIONS[def.id]);
      if (d < 0.17 && (!bestHit || d < bestHit.dist)) {
        bestHit = { kind: 'ingredient', id: def.id, dist: d };
      }
    }
    for (const station of this.pinchStations.values()) {
      const limit = Math.max(0.17, station.hitRadius + 0.06);
      const d = pinchPoint.distanceTo(station.hitCenterWorld);
      if (d < limit && (!bestHit || d < bestHit.dist)) {
        bestHit = { kind: 'station', id: station.stationId, dist: d };
      }
    }

    // 2. Seated / arm's-length pinch: test hand aim ray against all ingredients & cooktop stations
    if (!bestHit) {
      let bestRayScore = 0.15;
      for (const def of ALL_INGREDIENTS) {
        if (!this.engine.isIngredientUnlocked(def.id)) continue;
        const pos = INGREDIENT_POSITIONS[def.id];
        this.rayToTarget.subVectors(pos, aimOrigin);
        const along = this.rayToTarget.dot(aimDir);
        if (along < 0.08 || along > 2.5) continue;
        const perp = Math.sqrt(Math.max(0, this.rayToTarget.lengthSq() - along * along));
        if (perp < bestRayScore) {
          bestRayScore = perp;
          bestHit = { kind: 'ingredient', id: def.id, dist: perp };
        }
      }
      for (const station of this.pinchStations.values()) {
        this.rayToTarget.subVectors(station.hitCenterWorld, aimOrigin);
        const along = this.rayToTarget.dot(aimDir);
        if (along < 0.08 || along > 2.5) continue;
        const perp = Math.sqrt(Math.max(0, this.rayToTarget.lengthSq() - along * along));
        const maxPerp = Math.min(bestRayScore, Math.max(0.14, station.hitRadius));
        if (perp < maxPerp) {
          bestRayScore = perp;
          bestHit = { kind: 'station', id: station.stationId, dist: perp };
        }
      }
    }

    if (!bestHit) return;
    if (bestHit.kind === 'ingredient') {
      const initialPos = INGREDIENT_POSITIONS[bestHit.id].clone();
      initialPos.y += 0.16;
      this.beginIngredientDrag(bestHit.id, {
        sourceKind: 'real-hand',
        handSide: side,
        initialPos,
      });
    } else {
      this.handlePinchStation(bestHit.id);
    }
  }

  private handleRealHandPinchMove(
    side: HandSide,
    pinchPoint: THREE.Vector3,
    aimOrigin: THREE.Vector3,
    aimDir: THREE.Vector3,
  ): void {
    if (this.tutorialActive || !this.activeDrag) return;
    if (this.activeDrag.sourceKind !== 'real-hand' || this.activeDrag.handSide !== side) return;

    // Direct reach over the cooktop uses the hand's exact 3D pinch point; seated reach projects the hand aim ray
    const isDirectReach =
      pinchPoint.y >= COOKTOP_Y - 0.08 &&
      pinchPoint.y <= COOKTOP_Y + 0.72 &&
      pinchPoint.z <= -0.22 &&
      pinchPoint.z >= -1.85;

    if (isDirectReach) {
      _dragHitPos.copy(pinchPoint);
      this.updateActiveDragPosition(_dragHitPos);
    } else {
      _dragRay.set(aimOrigin, aimDir);
      if (_dragRay.intersectPlane(_dragPlane, _dragHitPos)) {
        this.updateActiveDragPosition(_dragHitPos);
      }
    }
  }

  private handleRealHandPinchEnd(side: HandSide): void {
    if (!this.activeDrag) return;
    if (this.activeDrag.sourceKind !== 'real-hand' || this.activeDrag.handSide !== side) return;
    this.finishActiveDrag();
  }

  private handleIngredientObjectSelectStart(id: IngredientId, event: xb.SelectEvent): void {
    if (this.tutorialActive) return;

    // Deduplicate when desktop pointerdown already initiated the drag on the same click
    if (this.activeDrag && this.activeDrag.id === id && performance.now() - this.activeDrag.startedAt < 120) {
      this.activeDrag.controller = event.source.controller;
      return;
    }

    if (!this.engine.isIngredientUnlocked(id)) {
      this.handleSelectIngredient(id);
      return;
    }

    if (event.source.type !== 'mouse' && !this.realHandTracker?.tryAcquireSingleAction()) {
      return;
    }

    const initialPos = INGREDIENT_POSITIONS[id].clone();
    initialPos.y += 0.16;
    this.beginIngredientDrag(id, {
      sourceKind: 'xr-select',
      controller: event.source.controller,
      initialPos,
    });
  }

  onSelecting(event: xb.SelectEvent): void {
    if (this.tutorialActive || !this.activeDrag) return;
    if (this.activeDrag.sourceKind !== 'xr-select') return;
    if (this.activeDrag.controller && event.source.controller !== this.activeDrag.controller) return;
    // Desktop mouse pointermove handles mouse drags smoothly at full pointer resolution
    if (event.source.type === 'mouse') return;

    const controller = event.source.controller;
    if (!controller) return;
    if (event.source.type === 'direct-touch') {
      controller.getWorldPosition(_dragHitPos);
      this.updateActiveDragPosition(_dragHitPos);
      return;
    }

    controller.getWorldPosition(_ctrlOrigin);
    controller.getWorldQuaternion(_ctrlQuat);
    _ctrlDir.set(0, 0, -1).applyQuaternion(_ctrlQuat).normalize();
    _dragRay.set(_ctrlOrigin, _ctrlDir);
    if (_dragRay.intersectPlane(_dragPlane, _dragHitPos)) {
      this.updateActiveDragPosition(_dragHitPos);
    }
  }

  onSelectEnd(event: xb.SelectEndEvent): void {
    if (!this.activeDrag) return;
    if (
      this.activeDrag.sourceKind === 'xr-select' &&
      (!this.activeDrag.controller || event.source.controller === this.activeDrag.controller)
    ) {
      this.finishActiveDrag();
    }
  }

  private beginIngredientDrag(
    id: IngredientId,
    opts: {
      sourceKind: ActiveIngredientDrag['sourceKind'];
      pointerId?: number;
      controller?: xb.Controller;
      handSide?: HandSide;
      initialPos: THREE.Vector3;
    },
  ): void {
    if (!this.engine.isIngredientUnlocked(id)) {
      this.handleSelectIngredient(id);
      return;
    }

    if (this.activeDrag) {
      this.cancelActiveDrag();
    }

    const def = getIngredientById(id);
    const actor = this.ingredientActors.get(id);
    if (!actor) return;

    this.activeDrag = {
      id,
      sourceKind: opts.sourceKind,
      pointerId: opts.pointerId,
      controller: opts.controller,
      handSide: opts.handSide,
      startPos: opts.initialPos.clone(),
      currentPos: opts.initialPos.clone(),
      maxMovedDist: 0,
      overCauldron: false,
      startedAt: performance.now(),
    };

    actor.setDragging(true, false);
    actor.setDragWorldPosition(opts.initialPos, false);
    this.kitchen.cauldronMonster.setDragState(opts.initialPos, false);
    this.sound.playIngredientLift(def.cooktopSlot);
    this.showStatusBanner(
      `Holding ${def.shortName} — drag & drop into the Purple Cauldron Monster!`,
      3200,
    );
    document.body.dataset.dragging = id;
    this.syncUI();
  }

  private updateActiveDragPosition(rawWorldPos: THREE.Vector3): void {
    if (!this.activeDrag) return;
    const drag = this.activeDrag;

    // Clamp smoothly over the stone cooktop & lift gently as it arcs over the monster's rim
    const clampedX = THREE.MathUtils.clamp(rawWorldPos.x, -1.45, 1.45);
    const clampedZ = THREE.MathUtils.clamp(rawWorldPos.z, -1.62, -0.45);
    const cauldronX = this.kitchen.cauldronWorldPos.x;
    const cauldronZ = this.kitchen.cauldronWorldPos.z;
    const distToCauldron = Math.hypot(clampedX - cauldronX, clampedZ - cauldronZ);
    const overCauldron = distToCauldron <= CAULDRON_DROP_RADIUS;

    const rimArc = THREE.MathUtils.clamp(1 - distToCauldron / 0.65, 0, 1) * 0.14;
    const targetY =
      drag.sourceKind === 'real-hand'
        ? THREE.MathUtils.clamp(rawWorldPos.y, COOKTOP_Y + 0.14, COOKTOP_Y + 0.56)
        : COOKTOP_Y + 0.22 + rimArc;

    drag.currentPos.set(clampedX, targetY, clampedZ);
    const moved = Math.hypot(
      drag.currentPos.x - drag.startPos.x,
      drag.currentPos.z - drag.startPos.z,
    );
    if (moved > drag.maxMovedDist) {
      drag.maxMovedDist = moved;
    }

    const prevOver = drag.overCauldron;
    drag.overCauldron = overCauldron;

    const actor = this.ingredientActors.get(drag.id);
    actor?.setDragWorldPosition(drag.currentPos, overCauldron);
    this.kitchen.cauldronMonster.setDragState(drag.currentPos, overCauldron);

    if (prevOver !== overCauldron) {
      const def = getIngredientById(drag.id);
      if (overCauldron) {
        this.showStatusBanner(
          `Release to feed ${def.shortName} to the Purple Cauldron Monster!`,
          2800,
        );
      } else {
        this.showStatusBanner(
          `Holding ${def.shortName} — drag over the Purple Cauldron Monster!`,
          2800,
        );
      }
      this.syncUI();
    }
  }

  private finishActiveDrag(): void {
    const drag = this.activeDrag;
    if (!drag) return;
    this.activeDrag = null;
    delete document.body.dataset.dragging;

    const actor = this.ingredientActors.get(drag.id);
    actor?.setDragging(false, false);
    this.kitchen.cauldronMonster.setDragState(null, false);

    const def = getIngredientById(drag.id);
    const wasDragged = drag.maxMovedDist >= DRAG_MOVE_THRESHOLD;

    if (wasDragged && drag.overCauldron) {
      this.handleFeedIngredientToMonster(drag.id);
      return;
    }

    if (!wasDragged) {
      // Quick click / tap still toggles cleanly for convenience & accessibility
      this.handleSelectIngredient(drag.id);
      return;
    }

    // Released away from the Cauldron Monster -> spring back to coaster
    this.sound.playIngredientReturn();
    this.showStatusBanner(
      `Returned ${def.shortName} — drop it onto the Purple Cauldron Monster to add!`,
      2600,
    );
    this.syncUI();
  }

  private cancelActiveDrag(): void {
    if (!this.activeDrag) return;
    const actor = this.ingredientActors.get(this.activeDrag.id);
    actor?.setDragging(false, false);
    this.kitchen?.cauldronMonster.setDragState(null, false);
    this.activeDrag = null;
    delete document.body.dataset.dragging;
    this.syncUI();
  }

  private handleFeedIngredientToMonster(id: IngredientId): void {
    if (this.tutorialActive) return;
    this.clearTransientBanner();
    const res = this.engine.addIngredient(id);
    const def = getIngredientById(id);
    if (res.ok) {
      this.sound.playMonsterChomp(def.cooktopSlot);
      this.kitchen.cauldronMonster.triggerEat(def.colorHex);
      this.particles.emitBurst(this.kitchen.cauldronWorldPos, def.glowHex, 18, 0.55);
      this.particles.emitBurst(this.kitchen.cauldronWorldPos, 0xc084fc, 12, 0.45);
    } else if (res.reason === 'already_added') {
      this.kitchen.cauldronMonster.triggerEat(def.colorHex);
      this.sound.playIngredientReturn();
    } else if (res.reason === 'full') {
      this.kitchen.cauldronMonster.triggerClearReact();
      this.sound.playIngredientReturn();
    }
    this.syncUI();
  }

  private updateHandTrackingReadout(handStatus: HandTrackingStatus): void {
    const stateTag = handStatus.rightPose || handStatus.leftPose
      ? 'PINCH (1-Hand Lock)'
      : handStatus.inCooldown
        ? 'LOCKED (Release to Neutral)'
        : 'NEUTRAL (Safe Rest)';

    const key = `${handStatus.leftTracked}|${handStatus.rightTracked}|${stateTag}`;
    if (key === this.lastHandStatusKey) return;
    this.lastHandStatusKey = key;

    const trackedList: string[] = [];
    if (handStatus.leftTracked) trackedList.push('L ✓');
    if (handStatus.rightTracked) trackedList.push('R ✓');

    const activePose = handStatus.rightPose ?? handStatus.leftPose;
    if (trackedList.length > 0) {
      this.vrHandsStatusText.text = `HANDS: ${trackedList.join(' ')} · ${stateTag}`;
      this.vrHandsStatusText.style.color = activePose
        ? '#fde047'
        : handStatus.inCooldown
          ? '#fbbf24'
          : '#93c5fd';
    } else {
      this.vrHandsStatusText.text = 'HANDS: Neutral Rest (Drag or pinch 1 item)';
      this.vrHandsStatusText.style.color = '#fde68a';
    }

    document.body.dataset.handsTracked = trackedList.length > 0 ? trackedList.join(',') : 'none';
    document.body.dataset.handPose = activePose ?? (trackedList.length > 0 ? 'neutral' : 'none');
  }

  private handleSelectIngredient(id: IngredientId): void {
    if (this.tutorialActive) return;
    this.clearTransientBanner();
    const wasSelected = this.engine.getSnapshot().selectedIngredients.includes(id);
    const res = this.engine.selectIngredient(id);
    const def = getIngredientById(id);
    if (res.ok) {
      if (!wasSelected) {
        this.sound.playMonsterChomp(def.cooktopSlot);
        this.kitchen.cauldronMonster.triggerEat(def.colorHex);
      } else {
        this.sound.playIngredientPick(def.cooktopSlot);
      }
      this.particles.emitBurst(INGREDIENT_POSITIONS[id], def.glowHex, 12, 0.42);
      this.particles.emitBurst(this.kitchen.cauldronWorldPos, def.colorHex, 12, 0.38);
    }
    this.syncUI();
  }

  private handleCastSpell(spell: SpellId): void {
    this.clearTransientBanner();
    this.engine.castSpell(spell);
    this.sound.playSpell(spell);
    this.kitchen.cauldronMonster.triggerSpellReact(spell);
    const burstColor =
      spell === 'ignite' ? 0xff7b00 : spell === 'stir' ? 0x60d5ff : 0xfde047;
    this.particles.emitBurst(this.kitchen.cauldronWorldPos, burstColor, 22, 0.72);
    this.syncUI();
  }

  private handleBrew(): void {
    this.clearTransientBanner();
    const res = this.engine.brew();
    if (!res.ok || !res.dish) {
      this.syncUI();
      return;
    }

    this.sound.playBrewComplete(res.dish.isRare);
    this.kitchen.cauldronMonster.triggerBrewReact();
    this.particles.emitBurst(this.kitchen.cauldronWorldPos, res.dish.accentColor, 28, 0.85);
    this.particles.emitBurst(this.kitchen.servingPassPos, res.dish.dishColor, 20, 0.55);

    // Remove previous dish if any and materialize freshly plated 3D dish on stone serving pass
    this.clearPassDishMesh();
    this.platedDishMesh = buildPlatedDishMesh(res.dish);
    this.platedDishMesh.position.copy(this.kitchen.servingPassPos);
    this.add(this.platedDishMesh);

    const snap = this.engine.getSnapshot();
    if (snap.recentlyUnlocked.length > 0) {
      this.sound.playUnlockRare();
      for (const rareId of snap.recentlyUnlocked) {
        this.particles.emitBurst(INGREDIENT_POSITIONS[rareId], 0xffe66d, 26, 0.75);
      }
    }

    this.syncUI();
  }

  private handleClearCauldron(): void {
    this.clearTransientBanner();
    this.engine.clearCauldron();
    this.kitchen.cauldronMonster.triggerClearReact();
    this.syncUI();
  }

  private handleCallWaiter(
    source: 'voice' | 'button' | 'spatial' | 'key' | 'bell',
    heardPhrase?: string,
  ): void {
    if (this.waiter.isBusy()) {
      this.showStatusBanner('Palmo the Hand Monster is already gliding to the serving pass!');
      return;
    }
    this.sound.playWaiterBell();
    this.voiceListener?.suppressAcousticFor(1800);

    const snap = this.engine.getSnapshot();
    this.activeDeliveryPatron = snap.currentOrder.patronName;
    const deliverySpot = this.customers.getDeliverySpotForPatron(this.activeDeliveryPatron);
    this.waiter.setDeliveryRoute(deliverySpot.standPos, deliverySpot.tableLookPos);
    this.waiter.summon();
    this.particles.emitBurst(this.kitchen.servingPassPos, 0x34d399, 14, 0.38);

    const hasDish = Boolean(snap.readyDish);
    const prefix =
      source === 'voice' && heardPhrase
        ? `Heard "${heardPhrase}" — `
        : source === 'bell'
          ? 'Rang Service Bell — '
          : 'Chef called "Hands" — ';
    if (hasDish) {
      this.showStatusBanner(
        `${prefix}Palmo is grabbing the order to serve ${this.activeDeliveryPatron}'s table!`,
      );
      this.speakTavernLine(`Hands! Palmo is bringing it straight to ${this.activeDeliveryPatron}'s table!`);
    } else {
      this.showStatusBanner(`${prefix}Palmo is checking the pass (brew a dish first!).`);
      this.speakTavernLine('Coming, Chef! Checking the serving pass.');
    }
    this.syncUI();
  }

  private handleWaiterAtPass(): { hasDish: boolean; dishMesh: THREE.Group | null } {
    const snap = this.engine.getSnapshot();
    if (!snap.readyDish) {
      this.showStatusBanner(
        'Palmo: "The serving pass is empty, Chef — feed 2–3 ingredients to the Cauldron Monster first!"',
      );
      this.speakTavernLine('The pass is empty, Chef. Brew a dish first!');
      this.syncUI();
      return { hasDish: false, dishMesh: null };
    }

    const servedPatron = snap.currentOrder.patronName;
    this.activeDeliveryPatron = servedPatron;
    const spot = this.customers.getDeliverySpotForPatron(servedPatron);
    this.waiter.setDeliveryRoute(spot.standPos, spot.tableLookPos);

    const mesh = this.platedDishMesh;
    if (mesh) {
      this.remove(mesh);
      this.platedDishMesh = null;
    }

    const res = this.engine.serveReadyDish();
    if (res.ok) {
      this.clearTransientBanner();
      this.sound.playWaiterServe();
      this.particles.emitBurst(this.kitchen.servingPassPos, 0x34d399, 24, 0.65);
      const nextSnap = this.engine.getSnapshot();
      if (nextSnap.recentlyUnlocked.length > 0) {
        this.sound.playUnlockRare();
        for (const rareId of nextSnap.recentlyUnlocked) {
          this.particles.emitBurst(INGREDIENT_POSITIONS[rareId], 0x38e8ff, 28, 0.8);
        }
      }
      this.showStatusBanner(
        `Palmo grabbed ${res.dish?.name ?? 'the dish'} — gliding up to ${servedPatron}'s dining table!`,
      );
      this.speakTavernLine(
        res.matchedOrder
          ? `Splendid ${res.dish?.name}! Bringing it straight to ${servedPatron}'s table!`
          : `Serving ${res.dish?.name} to the dining table!`,
      );
    }

    this.syncUI();
    return { hasDish: true, dishMesh: mesh };
  }

  private handleWaiterDeliverAtTable(dishMesh: THREE.Group | null): void {
    const patron = this.activeDeliveryPatron ?? this.engine.getSnapshot().currentOrder.patronName;
    let burstPos: THREE.Vector3;
    if (dishMesh) {
      burstPos = this.customers.placeServedDishOnTable(patron, dishMesh);
    } else {
      burstPos = this.customers.getDeliverySpotForPatron(patron).platePos;
    }
    this.customers.triggerCelebrate(patron);
    this.particles.emitBurst(burstPos, 0xf7c948, 26, 0.68);
    this.sound.playWaiterServe();
    this.showStatusBanner(`Palmo served ${patron} at their dining table!`);
    this.syncUI();
  }

  private handleWaiterFinishedServing(): void {
    this.activeDeliveryPatron = null;
    this.syncUI();
  }

  private clearPassDishMesh(): void {
    if (this.platedDishMesh) {
      this.remove(this.platedDishMesh);
      this.platedDishMesh = null;
    }
  }

  private toggleGuide(explicitOpen?: boolean): void {
    const next = explicitOpen !== undefined ? explicitOpen : !this.hud.isGuideOpen();
    this.hud.setGuideOpen(next);
    this.guideCard.visible = next;
    this.syncUI();
  }

  private panPitch(deltaRad: number): void {
    const camera = xb.core.camera;
    if (camera && !this.panAnimationActive) {
      this.currentPitch = camera.rotation.x;
      this.targetPitch = camera.rotation.x;
      this.currentYaw = camera.rotation.y;
      this.targetYaw = camera.rotation.y;
    }
    this.targetPitch = clampPitchAngle(this.targetPitch + deltaRad);
    this.panAnimationActive = true;
  }

  private resetView(): void {
    const camera = xb.core.camera;
    if (camera) {
      this.currentPitch = camera.rotation.x;
      this.currentYaw = camera.rotation.y;
    }
    this.targetPitch = -0.14;
    this.targetYaw = 0;
    this.panAnimationActive = true;
  }

  private toggleMute(): void {
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    this.hud.setMuted(next);
  }

  private clearTransientBanner(): void {
    this.transientChangeMessage = null;
    this.transientChangeUntil = 0;
    this.hud.clearTransientStatus();
  }

  private showStatusBanner(message: string, durationMs = 4500): void {
    this.transientChangeMessage = message;
    this.transientChangeUntil = performance.now() + durationMs;
    this.hud.setTransientStatus(message, durationMs);
    if (this.vrStatusText) {
      this.vrStatusText.text = message;
    }
    if (this.cauldronChangeText) {
      this.cauldronChangeText.text = message;
      this.cauldronChangeText.style.color = '#fef08a';
    }
  }

  private handleVoiceStatusChange(
    status: VoiceStatus,
    detail: string,
    mode?: VoiceEngineMode,
  ): void {
    this.hud.setMicStatus(status, detail, mode);
    this.updateSpatialVoiceButton(status, mode);
    if (status === 'blocked' || status === 'unsupported') {
      this.showStatusBanner(detail, 5000);
    } else if (status === 'listening') {
      this.showStatusBanner(detail, 3500);
    }
  }

  private updateSpatialVoiceButton(status: VoiceStatus, mode?: VoiceEngineMode): void {
    if (!this.spatialVoiceBtn) return;
    // Always keep the VR Voice button clickable so players in VR can toggle or retry mic permission
    this.spatialVoiceBtn.disabled = false;
    this.lastVoiceBarStr = '';

    if (status === 'listening') {
      this.voiceBaseLabel = mode === 'mic-vad' ? 'VR Mic: "Hands" ON' : 'Voice: "Hands" ON';
      this.spatialVoiceBtn.label = this.voiceBaseLabel;
      this.spatialVoiceBtn.icon = 'mic';
      this.spatialVoiceBtn.style.backgroundColor = '#255c43';
      this.spatialVoiceBtn.style.borderColor = '#6ee7b7';
      this.spatialVoiceBtn.style.color = '#ecfdf5';
    } else if (status === 'starting') {
      this.voiceBaseLabel = 'Starting Mic...';
      this.spatialVoiceBtn.label = this.voiceBaseLabel;
      this.spatialVoiceBtn.icon = 'mic';
      this.spatialVoiceBtn.style.backgroundColor = '#5c4119';
      this.spatialVoiceBtn.style.borderColor = '#fbbf24';
      this.spatialVoiceBtn.style.color = '#fef3c7';
    } else if (status === 'blocked') {
      this.voiceBaseLabel = 'Allow Mic ("Hands")';
      this.spatialVoiceBtn.label = this.voiceBaseLabel;
      this.spatialVoiceBtn.icon = 'mic_off';
      this.spatialVoiceBtn.style.backgroundColor = '#7a222d';
      this.spatialVoiceBtn.style.borderColor = '#fca5a5';
      this.spatialVoiceBtn.style.color = '#fee2e2';
    } else {
      this.voiceBaseLabel = 'Enable Voice "Hands"';
      this.spatialVoiceBtn.label = this.voiceBaseLabel;
      this.spatialVoiceBtn.icon = 'mic';
      this.spatialVoiceBtn.style.backgroundColor = '#2a3472';
      this.spatialVoiceBtn.style.borderColor = '#38e8ff';
      this.spatialVoiceBtn.style.color = '#f4f7ff';
    }
  }

  private handleVoiceAudioLevel(level: number): void {
    if (!this.spatialVoiceBtn || this.voiceListener.getStatus() !== 'listening') return;
    const bars = Math.min(4, Math.floor(level * 5));
    const meter = bars > 0 ? `  [${'|'.repeat(bars)}${'.'.repeat(4 - bars)}]` : '';
    if (meter === this.lastVoiceBarStr) return;
    this.lastVoiceBarStr = meter;
    this.spatialVoiceBtn.label = `${this.voiceBaseLabel}${meter}`;
    document.body.dataset.micLevel = level.toFixed(2);
  }

  private toggleVoiceListening(): void {
    if (this.voiceListener.isActiveOrStarting()) {
      this.voiceListener.stop();
      this.showStatusBanner('Voice listening paused. Tap Voice or press H anytime.', 3000);
    } else {
      void this.voiceListener.start({ userInitiated: true });
    }
  }

  private handleVoiceCommand(
    cmd: VoiceCommandType,
    heardPhrase: string,
    _mode: VoiceEngineMode,
  ): void {
    if (cmd === 'call_waiter') {
      this.handleCallWaiter('voice', heardPhrase);
    }
  }

  private speakTavernLine(text: string): void {
    if (this.sound.isMuted()) return;
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return;
    }
    try {
      const synth = window.speechSynthesis;
      const voices = synth.getVoices();
      if (voices.length === 0) return;

      // Cleanly replace any in-flight line so back-to-back waiter dialogue never rejects
      if (synth.speaking || synth.pending) {
        synth.cancel();
      }

      const utterance = new SpeechSynthesisUtterance(text);
      const voice =
        voices.find((v) => v.lang.toLowerCase().startsWith('en') && v.name.includes('Google')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en'));
      if (voice) {
        utterance.voice = voice;
      }
      utterance.lang = 'en-US';
      utterance.pitch = 1.0;
      utterance.rate = 1.05;
      utterance.volume = 0.85;
      utterance.onerror = () => {
        // Ignore browser interruption or autoplay-policy speech errors silently
      };
      this.voiceListener?.suppressAcousticFor(2600);
      synth.speak(utterance);
    } catch {
      // Ignore if speech synthesis is unavailable
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (!this.sessionActive) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      return;
    }

    if (this.tutorialActive) {
      if (event.code === 'ArrowRight' && !event.repeat) {
        event.preventDefault();
        this.gestureTutorial.nextStep();
      } else if (event.code === 'ArrowLeft' && !event.repeat) {
        event.preventDefault();
        this.gestureTutorial.prevStep();
      } else if (event.code === 'KeyV' && !event.repeat) {
        this.gestureTutorial.toggleView();
      } else if ((event.code === 'Enter' || event.code === 'Space') && !event.repeat) {
        event.preventDefault();
        this.finishTutorialAndStartGame();
      }
      return;
    }

    this.heldKeys.add(event.code);

    if (event.code === 'ArrowUp' || event.code === 'ArrowDown' || event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
      event.preventDefault();
    } else if (event.code === 'KeyH' && !event.repeat) {
      this.handleCallWaiter('key');
    } else if (event.code === 'KeyG' && !event.repeat) {
      this.toggleGuide();
    } else if (event.code === 'KeyM' && !event.repeat) {
      this.toggleMute();
    } else if (event.code === 'Escape' && this.hud.isGuideOpen()) {
      this.toggleGuide(false);
    }
  }

  private handleKeyUp(event: KeyboardEvent): void {
    this.heldKeys.delete(event.code);
  }

  private projectPointerToCooktop(clientX: number, clientY: number, out: THREE.Vector3): boolean {
    const camera = xb.core.camera;
    if (!camera) return false;
    _pointerNdc.set(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1,
    );
    _dragRaycaster.setFromCamera(_pointerNdc, camera);
    return Boolean(_dragRaycaster.ray.intersectPlane(_dragPlane, out));
  }

  private handlePointerDown(event: PointerEvent): void {
    if (!this.sessionActive || this.tutorialActive) return;

    // Shift+left-drag pans vision without conflicting with XR Blocks Simulator Hands/User controls
    if (event.button === 0 && event.shiftKey) {
      const camera = xb.core.camera;
      if (camera) {
        this.currentPitch = camera.rotation.x;
        this.targetPitch = camera.rotation.x;
        this.currentYaw = camera.rotation.y;
        this.targetYaw = camera.rotation.y;
      }
      this.draggingLook = true;
      this.lastDragX = event.clientX;
      this.lastDragY = event.clientY;
      return;
    }

    // Desktop / Simulator mouse & touch drag-and-drop for 3D cooktop ingredients
    if (event.button !== 0 || xb.core.renderer?.xr?.isPresenting) return;
    const targetEl = event.target as HTMLElement | null;
    if (targetEl?.closest('#hearth-hud, .grimoire-backdrop, #XRButtonWrapper, button')) {
      return;
    }

    const camera = xb.core.camera;
    if (!camera) return;
    _pointerNdc.set(
      (event.clientX / window.innerWidth) * 2 - 1,
      -(event.clientY / window.innerHeight) * 2 + 1,
    );
    _dragRaycaster.setFromCamera(_pointerNdc, camera);
    const hits = _dragRaycaster.intersectObjects(this.ingredientHitProxies, false);
    if (hits.length === 0) return;

    const ingId = hits[0].object.userData.ingredientId as IngredientId | undefined;
    if (!ingId) return;

    const initialPos = INGREDIENT_POSITIONS[ingId].clone();
    initialPos.y += 0.16;
    if (this.projectPointerToCooktop(event.clientX, event.clientY, _dragHitPos)) {
      initialPos.copy(_dragHitPos);
    }

    this.beginIngredientDrag(ingId, {
      sourceKind: 'pointer',
      pointerId: event.pointerId,
      initialPos,
    });
  }

  private handlePointerMove(event: PointerEvent): void {
    if (this.draggingLook) {
      const dx = event.clientX - this.lastDragX;
      const dy = event.clientY - this.lastDragY;
      this.lastDragX = event.clientX;
      this.lastDragY = event.clientY;

      this.targetYaw = THREE.MathUtils.clamp(this.targetYaw - dx * 0.0045, -1.35, 1.35);
      this.targetPitch = clampPitchAngle(this.targetPitch - dy * 0.0045);
      return;
    }

    if (
      this.activeDrag &&
      (this.activeDrag.sourceKind === 'pointer' || this.activeDrag.sourceKind === 'xr-select') &&
      !xb.core.renderer?.xr?.isPresenting
    ) {
      if (
        this.activeDrag.pointerId !== undefined &&
        event.pointerId !== this.activeDrag.pointerId
      ) {
        return;
      }
      if (this.projectPointerToCooktop(event.clientX, event.clientY, _dragHitPos)) {
        this.updateActiveDragPosition(_dragHitPos);
      }
    }
  }

  private handlePointerUp(event: PointerEvent): void {
    this.draggingLook = false;
    if (
      this.activeDrag &&
      (this.activeDrag.sourceKind === 'pointer' || this.activeDrag.sourceKind === 'xr-select') &&
      !xb.core.renderer?.xr?.isPresenting
    ) {
      if (
        this.activeDrag.pointerId !== undefined &&
        event.pointerId !== this.activeDrag.pointerId
      ) {
        return;
      }
      this.finishActiveDrag();
    }
  }

  private syncUI(): void {
    const snap = this.engine.getSnapshot();
    const waiterBusy = this.waiter.isBusy();
    this.customers?.setActivePatron(snap.currentOrder.patronName);

    // Update 3D ingredient actor states & live dynamic plaques
    const orderRecipe = getRecipeById(snap.currentOrder.desiredRecipeId);
    const dishMatchesOrder = Boolean(orderRecipe && snap.readyDish?.recipeId === orderRecipe.id);
    for (const [id, actor] of this.ingredientActors.entries()) {
      actor.setUnlocked(this.engine.isIngredientUnlocked(id));
      actor.setSelected(snap.selectedIngredients.includes(id));
      const neededForOrder = Boolean(
        orderRecipe &&
          !dishMatchesOrder &&
          orderRecipe.required.includes(id) &&
          !snap.selectedIngredients.includes(id),
      );
      actor.setOrderNeeded(neededForOrder);
    }

    // Highlight active/recommended 3D Pinch Stations & update live readable plaques
    const preferredSpell = orderRecipe?.preferredSpell;
    const canBrew = snap.selectedIngredients.length >= 2 && !snap.readyDish;
    const waiterState = this.waiter.getState();

    const ignisStation = this.pinchStations.get('ignite');
    ignisStation?.setHighlighted(snap.activeSpells.includes('ignite') || preferredSpell === 'ignite');
    ignisStation?.setStatusText(
      'IGNIS',
      snap.heatLevel === 'dragonfire'
        ? 'DRAGONFIRE +35%'
        : snap.heatLevel === 'simmer'
          ? 'SIMMER +15%'
          : preferredSpell === 'ignite'
            ? '★ ORDER SPELL'
            : 'WARM · PINCH',
      snap.heatLevel === 'dragonfire' ? '#fb923c' : '#ff9f1c',
    );

    const swirlStation = this.pinchStations.get('stir');
    swirlStation?.setHighlighted(snap.activeSpells.includes('stir') || preferredSpell === 'stir');
    swirlStation?.setStatusText(
      'SWIRL',
      snap.stirStacks >= 3
        ? '×3 MAX (+54%)'
        : snap.stirStacks > 0
          ? `×${snap.stirStacks} (+${snap.stirStacks * 18}%)`
          : preferredSpell === 'stir'
            ? '★ ORDER SPELL'
            : '0/3 · PINCH',
      snap.stirStacks > 0 ? '#38bdf8' : '#7dd3fc',
    );

    const glazeStation = this.pinchStations.get('enchant');
    const glazeActive = snap.activeSpells.includes('enchant');
    glazeStation?.setHighlighted(glazeActive || preferredSpell === 'enchant');
    glazeStation?.setStatusText(
      'GLAZE',
      glazeActive
        ? 'ACTIVE ✓ (+30%)'
        : preferredSpell === 'enchant'
          ? '★ ORDER SPELL'
          : 'OFF · PINCH',
      glazeActive ? '#4ade80' : '#fde047',
    );

    const brewStation = this.pinchStations.get('brew');
    const draggingOverMonster = Boolean(this.activeDrag?.overCauldron);
    brewStation?.setHighlighted(canBrew || draggingOverMonster);
    brewStation?.setStatusText(
      'CAULDRON MONSTER',
      draggingOverMonster
        ? '★ DROP TO FEED!'
        : this.activeDrag
          ? 'FEED ME HERE!'
          : snap.readyDish
            ? 'PLATED ON PASS →'
            : canBrew
              ? `PINCH: BREW (${snap.selectedIngredients.length}/3)!`
              : snap.selectedIngredients.length === 1
                ? '1/3 · FEED 1 MORE'
                : 'DRAG 2–3 ITEMS IN',
      draggingOverMonster
        ? '#f0abfc'
        : canBrew
          ? '#34d399'
          : snap.readyDish
            ? '#fde047'
            : '#d8b4fe',
    );

    const clearStation = this.pinchStations.get('clear');
    clearStation?.setHighlighted(snap.selectedIngredients.length > 0);
    clearStation?.setStatusText(
      'CLEAR',
      snap.selectedIngredients.length > 0
        ? `RESET (${snap.selectedIngredients.length} IN POT)`
        : 'POT EMPTY',
      snap.selectedIngredients.length > 0 ? '#f87171' : '#fca5a5',
    );

    const bellStation = this.pinchStations.get('call-waiter');
    bellStation?.setHighlighted(Boolean(snap.readyDish) && !waiterBusy);
    bellStation?.setStatusText(
      'BELL / HANDS',
      waiterState === 'approaching'
        ? 'PALMO GLIDING IN!'
        : waiterState === 'bowing' || waiterState === 'presenting'
          ? 'GRABBING ORDER!'
          : waiterState === 'serving_depart'
            ? 'FLYING TO TABLE...'
            : waiterState === 'serving_at_table'
              ? 'SERVING PATRON!'
              : waiterState === 'returning_home' || waiterState === 'returning_empty'
                ? 'RETURNING...'
                : snap.readyDish
                  ? 'PINCH / SAY "HANDS"!'
                  : 'CALL PALMO',
      waiterBusy ? '#6ee7b7' : snap.readyDish ? '#f7c948' : '#38e8ff',
    );

    // Update Center Live Cauldron & Latest-Change Readout Banner
    if (this.cauldronSummaryText && this.cauldronChangeText) {
      if (snap.readyDish) {
        this.cauldronSummaryText.text = `PLATED ON PASS: ${snap.readyDish.name} (${snap.readyDish.crowns} Cr)  ·  POTENCY ${snap.readyDish.potency}%`;
        this.cauldronSummaryText.style.color = '#6ee7b7';
      } else {
        const potItems =
          snap.selectedIngredients.length > 0
            ? snap.selectedIngredients.map((id) => getIngredientById(id).shortName).join(' + ')
            : 'Empty';
        const heatTag =
          snap.heatLevel === 'dragonfire'
            ? 'Dragonfire'
            : snap.heatLevel === 'simmer'
              ? 'Simmer'
              : 'Warm';
        const swirlTag = snap.stirStacks > 0 ? `  ·  Swirl ×${snap.stirStacks}` : '';
        const glazeTag = glazeActive ? '  ·  Glazed ✓' : '';
        this.cauldronSummaryText.text = `POT (${snap.selectedIngredients.length}/3): ${potItems}  ·  ${heatTag}${swirlTag}${glazeTag}  ·  ${snap.potency}%`;
        this.cauldronSummaryText.style.color = canBrew ? '#6ee7b7' : '#f5cc78';
      }
      const hasActiveTransient =
        Boolean(this.transientChangeMessage) && performance.now() < this.transientChangeUntil;
      if (hasActiveTransient && this.transientChangeMessage) {
        this.cauldronChangeText.text = this.transientChangeMessage;
        this.cauldronChangeText.style.color = '#fef08a';
      } else {
        this.transientChangeMessage = null;
        this.cauldronChangeText.text = snap.lastEventMessage;
        this.cauldronChangeText.style.color = '#ffffff';
      }
    }

    // Update Enlarged Left Order Request Directions Card (current ordered food only)
    const directions = buildOrderDirections(snap);
    this.orderDishTitleText.text = directions.dishName;
    this.orderPatronText.text = directions.patronLine;
    this.orderDirectionsText.text = directions.stepsText;

    // Update Right VR Kitchen Controls Card
    this.vrStatusText.text = snap.lastEventMessage;
    this.spatialBrewBtn.disabled = !canBrew;
    this.spatialWaiterBtn.disabled = waiterBusy;

    const phoenixStatus = snap.unlockedRare.includes('phoenix_spice') ? 'UNLOCKED' : 'LOCKED';
    const dewStatus = snap.unlockedRare.includes('celestial_dew') ? 'UNLOCKED' : 'LOCKED';
    this.guideRareText.text =
      `• Phoenix Feather Spice [${phoenixStatus}]: Brew 2 dishes OR cast Ignis + Ember-Scale Drumstick.\n` +
      `• Celestial Dewdrop [${dewStatus}]: Say "Hands!" to serve 1 dish OR earn 180 Crowns.`;

    // Update 2D medieval HUD
    this.hud.renderState(snap, waiterBusy);

    // Expose live observable telemetry attributes on document.body for verification
    document.body.dataset.crowns = String(snap.crowns);
    document.body.dataset.served = String(snap.dishesServed);
    document.body.dataset.selected = snap.selectedIngredients.join(',');
    document.body.dataset.dish = snap.readyDish ? snap.readyDish.name : '';
    document.body.dataset.waiter = this.waiter.getState();
    document.body.dataset.unlockedRare = snap.unlockedRare.join(',');
    document.body.dataset.orderCardDish = directions.dishName;
    document.body.dataset.orderCardSteps = directions.stepsText;
  }

  update(): void {
    const dt = Math.min(xb.getDeltaTime() || 0.016, 0.05);
    this.elapsed += dt;

    // Smooth vertical & horizontal vision panning in desktop simulator
    // Only drives camera rotation while a pan input or Look ↑/↓ animation is active so
    // XR Blocks Simulator's native User/Hands camera controls are never overwritten.
    const isPresentingXR = Boolean(xb.core.renderer?.xr?.isPresenting);
    if (this.sessionActive && !isPresentingXR) {
      const camera = xb.core.camera;
      const pitchSpeed = 1.15;
      const yawSpeed = 1.25;
      const keyPanning =
        this.heldKeys.has('ArrowUp') ||
        this.heldKeys.has('KeyR') ||
        this.heldKeys.has('ArrowDown') ||
        this.heldKeys.has('KeyF') ||
        this.heldKeys.has('ArrowLeft') ||
        this.heldKeys.has('ArrowRight');

      if (keyPanning && camera && !this.panAnimationActive && !this.draggingLook) {
        this.currentPitch = camera.rotation.x;
        this.targetPitch = camera.rotation.x;
        this.currentYaw = camera.rotation.y;
        this.targetYaw = camera.rotation.y;
      }

      if (this.heldKeys.has('ArrowUp') || this.heldKeys.has('KeyR')) {
        this.targetPitch = clampPitchAngle(this.targetPitch + pitchSpeed * dt);
        this.panAnimationActive = true;
      }
      if (this.heldKeys.has('ArrowDown') || this.heldKeys.has('KeyF')) {
        this.targetPitch = clampPitchAngle(this.targetPitch - pitchSpeed * dt);
        this.panAnimationActive = true;
      }
      if (this.heldKeys.has('ArrowLeft')) {
        this.targetYaw = THREE.MathUtils.clamp(this.targetYaw + yawSpeed * dt, -1.4, 1.4);
        this.panAnimationActive = true;
      }
      if (this.heldKeys.has('ArrowRight')) {
        this.targetYaw = THREE.MathUtils.clamp(this.targetYaw - yawSpeed * dt, -1.4, 1.4);
        this.panAnimationActive = true;
      }

      if (keyPanning || this.draggingLook || this.panAnimationActive) {
        this.currentPitch = THREE.MathUtils.damp(this.currentPitch, this.targetPitch, 9, dt);
        this.currentYaw = THREE.MathUtils.damp(this.currentYaw, this.targetYaw, 9, dt);

        if (
          !keyPanning &&
          !this.draggingLook &&
          Math.abs(this.currentPitch - this.targetPitch) < 0.002 &&
          Math.abs(this.currentYaw - this.targetYaw) < 0.002
        ) {
          this.currentPitch = this.targetPitch;
          this.currentYaw = this.targetYaw;
          this.panAnimationActive = false;
        }

        if (camera) {
          camera.rotation.order = 'YXZ';
          camera.rotation.x = this.currentPitch;
          camera.rotation.y = this.currentYaw;
        }
      } else if (camera) {
        this.currentPitch = camera.rotation.x;
        this.targetPitch = camera.rotation.x;
        this.currentYaw = camera.rotation.y;
        this.targetYaw = camera.rotation.y;
      }

      const pitchDeg = THREE.MathUtils.radToDeg(this.currentPitch);
      this.hud.setPitchDegrees(pitchDeg);
      document.body.dataset.pitch = this.currentPitch.toFixed(2);
    }

    // Compute blended cauldron liquid color from selected ingredients
    const snap = this.engine.getSnapshot();
    if (snap.selectedIngredients.length === 0) {
      _targetLiquidColor.set(0x7c3aed);
    } else {
      _targetLiquidColor.set(0x000000);
      for (const id of snap.selectedIngredients) {
        _tempColor.set(getIngredientById(id).colorHex);
        _targetLiquidColor.add(_tempColor);
      }
      _targetLiquidColor.multiplyScalar(1 / snap.selectedIngredients.length);
    }

    // Update medieval kitchen & living Purple Cauldron Monster animations
    this.kitchen.update(dt, this.elapsed, {
      heatLevel: snap.heatLevel,
      stirSpeed: snap.stirStacks,
      enchanted: snap.activeSpells.includes('enchant'),
      liquidColor: _targetLiquidColor,
      ingredientCount: snap.selectedIngredients.length,
    });

    // Warm hearth light subtle firelight flicker
    const baseIntensity =
      snap.heatLevel === 'dragonfire' ? 4.4 : snap.heatLevel === 'simmer' ? 3.6 : 2.9;
    this.hearthPointLight.intensity = baseIntensity + Math.sin(this.elapsed * 8.4) * 0.35;

    // Update whimsical ingredient actors & pinch cooktop stations
    for (const actor of this.ingredientActors.values()) {
      actor.updateActor(dt, this.elapsed);
    }
    for (const station of this.pinchStations.values()) {
      station.updateStation(dt, this.elapsed);
    }

    // Gentle hover rotation on freshly plated dish on the stone serving pass
    if (this.platedDishMesh) {
      this.platedDishMesh.rotation.y += dt * 0.55;
    }

    // Update Direct WebXR Real-Hand Registration, 3D Articulated Hands & Pinch Classifier
    let handStatus: HandTrackingStatus | undefined;
    if (this.realHandTracker) {
      handStatus = this.realHandTracker.update(dt);
      this.updateHandTrackingReadout(handStatus);
    }

    // Update Pre-Game Pinch & Cooktop Schematic Tutorial
    if (this.tutorialActive && this.gestureTutorial) {
      this.gestureTutorial.update(dt, handStatus);
    }

    // Drive WebXR frame-synchronized microphone sound tracking for "Hands"
    this.voiceListener?.tick();

    // Update Astroneer Customer NPCs & Palmo the Floating Hand Monster Server
    this.customers.update(dt, this.elapsed);
    this.waiter.update(dt);
    const currentWaiterState = this.waiter.getState();
    if (currentWaiterState !== this.lastWaiterState) {
      this.lastWaiterState = currentWaiterState;
      this.syncUI();
    }

    // Update pooled magical particles
    this.particles.update(
      dt,
      this.kitchen.cauldronWorldPos,
      _targetLiquidColor,
      this.platedDishMesh ? this.kitchen.servingPassPos : undefined,
    );
  }

  dispose(): void {
    this.cancelActiveDrag();
    this.voiceListener?.dispose();
    this.realHandTracker?.dispose();
    this.gestureTutorial?.dispose();
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('pointerdown', this.onPointerDownLook);
    window.removeEventListener('pointermove', this.onPointerMoveLook);
    window.removeEventListener('pointerup', this.onPointerUpLook);
    window.removeEventListener('pointercancel', this.onPointerUpLook);
    window.removeEventListener('blur', this.onWindowBlur);

    this.kitchen?.dispose();
    this.customers?.dispose();
    this.waiter?.dispose();
    this.particles.dispose();
    for (const actor of this.ingredientActors.values()) {
      actor.dispose();
    }
    for (const station of this.pinchStations.values()) {
      station.dispose();
    }
    this.envRenderTarget?.dispose();
    this.hud?.dispose();
    this.sound.dispose();
  }
}
