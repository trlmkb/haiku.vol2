import * as THREE from 'three';
import {
  GPUComputationRenderer,
  type Variable,
} from 'three/examples/jsm/misc/GPUComputationRenderer.js';
import type { Dimensions, Size } from './types';
import { simulationFragmentShader } from './shaders';
import Media from './media';

// Codrops "Grid Displacement Texture" parameters (hover distortion field).
const PARAMS = { relaxation: 0.965, size: 700, distance: 0.6, strength: 0.8 } as const;
const GRID_SIZE = Math.ceil(Math.sqrt(PARAMS.size));

/**
 * The fixed full-viewport WebGL layer. Builds a Media plane per <img>, drives
 * the scroll pixel-dissolve, and runs one shared GPU displacement grid that
 * follows the pointer — only the hovered photo reacts to it.
 */
export default class Canvas {
  private readonly element: HTMLCanvasElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private dimensions: Dimensions;
  sizes: Size = { width: 0, height: 0 };
  medias: Media[] = [];

  private readonly gpgpu: GPUComputationRenderer;
  private readonly gridVariable: Variable;
  private readonly mouse = new THREE.Vector2(0, 0);
  private readonly deltaScratch = new THREE.Vector2(0, 0);
  private readonly pointer = { x: -1, y: -1, inside: false };
  private lastHovered = -1;
  private lastScroll = 0;
  private wakeUntil = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.element = canvas;
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(
      75,
      window.innerWidth / window.innerHeight,
      0.1,
      100,
    );
    this.camera.position.z = 10;
    this.scene.add(this.camera);

    this.dimensions = {
      width: window.innerWidth,
      height: window.innerHeight,
      pixelRatio: Math.min(2, window.devicePixelRatio),
    };
    // preserveDrawingBuffer keeps the last frame on screen while the render loop
    // is idle (it only draws when something is animating).
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.element,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(this.dimensions.width, this.dimensions.height);
    this.renderer.setPixelRatio(this.dimensions.pixelRatio);
    this.setSizes();

    // --- Shared GPU displacement field ---
    this.gpgpu = new GPUComputationRenderer(GRID_SIZE, GRID_SIZE, this.renderer);
    const initialTexture = this.gpgpu.createTexture();
    this.gridVariable = this.gpgpu.addVariable('uGrid', simulationFragmentShader, initialTexture);
    this.gpgpu.setVariableDependencies(this.gridVariable, [this.gridVariable]);
    const sim = this.gridVariable.material.uniforms;
    sim.uMouse = { value: new THREE.Vector2(0, 0) };
    sim.uDeltaMouse = { value: new THREE.Vector2(0, 0) };
    sim.uMouseMove = { value: 0 };
    sim.uGridSize = { value: GRID_SIZE };
    sim.uRelaxation = { value: PARAMS.relaxation };
    sim.uDistance = { value: PARAMS.distance * 10 };
    const error = this.gpgpu.init();
    if (error !== null) console.error('Canvas: GPGPU init failed —', error);

    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
  }

  private setSizes(): void {
    const fov = this.camera.fov * (Math.PI / 180);
    const height = this.camera.position.z * Math.tan(fov / 2) * 2;
    const width = height * this.camera.aspect;
    this.sizes = { width, height };
  }

  private get gridTexture(): THREE.Texture {
    return this.gpgpu.getCurrentRenderTarget(this.gridVariable).texture;
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    this.pointer.x = event.clientX;
    this.pointer.y = event.clientY;
    this.pointer.inside = true;
    this.wake();
  };

  /** Keep the render loop running for a short window after activity. */
  private wake(ms = 1800): void {
    this.wakeUntil = performance.now() + ms;
  }

  createMedias(): void {
    const images = document.querySelectorAll<HTMLImageElement>('img[data-webgl]');
    images.forEach((image) => {
      this.medias.push(new Media({ element: image, scene: this.scene, sizes: this.sizes }));
    });
    this.medias.forEach((media) => {
      media.onReady = (): void => this.wake();
      media.observe();
      media.load();
    });
    this.wake(3000); // cover the initial reveals
  }

  onResize(): void {
    this.dimensions = {
      width: window.innerWidth,
      height: window.innerHeight,
      pixelRatio: Math.min(2, window.devicePixelRatio),
    };
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.setSizes();
    this.renderer.setPixelRatio(this.dimensions.pixelRatio);
    this.renderer.setSize(this.dimensions.width, this.dimensions.height);
    this.medias.forEach((media) => media.onResize(this.sizes));
  }

  /** Resolve the hovered photo and inject pointer movement into the grid. */
  private updateHover(): void {
    let hovered = -1;
    if (this.pointer.inside) {
      for (let i = 0; i < this.medias.length; i++) {
        const r = this.medias[i].getRect();
        if (
          this.pointer.x >= r.left &&
          this.pointer.x <= r.right &&
          this.pointer.y >= r.top &&
          this.pointer.y <= r.bottom
        ) {
          hovered = i;
          break;
        }
      }
    }

    for (let i = 0; i < this.medias.length; i++) {
      this.medias[i].setHoverTarget(i === hovered ? 1 : 0);
    }

    const sim = this.gridVariable.material.uniforms;
    if (hovered >= 0) {
      const r = this.medias[hovered].getRect();
      const uvX = (this.pointer.x - r.left) / r.width;
      const uvY = 1 - (this.pointer.y - r.top) / r.height;
      if (hovered !== this.lastHovered) {
        this.mouse.set(uvX, uvY);
      } else {
        this.deltaScratch
          .set(uvX - this.mouse.x, uvY - this.mouse.y)
          .multiplyScalar(PARAMS.strength * 100);
        (sim.uDeltaMouse.value as THREE.Vector2).copy(this.deltaScratch);
        this.mouse.set(uvX, uvY);
        sim.uMouseMove.value = 1;
      }
      (sim.uMouse.value as THREE.Vector2).copy(this.mouse);
    }
    this.lastHovered = hovered;
  }

  private stepSimulation(): void {
    const sim = this.gridVariable.material.uniforms;
    sim.uMouseMove.value = (sim.uMouseMove.value as number) * 0.95;
    (sim.uDeltaMouse.value as THREE.Vector2).multiplyScalar(sim.uRelaxation.value as number);
    this.gpgpu.compute();
  }

  render(scroll: number): void {
    const scrollDelta = Math.abs(scroll - this.lastScroll);
    this.lastScroll = scroll;
    if (scrollDelta > 0.05) this.wake();

    // Idle when nothing is moving: no scroll, no hover, no live grid, no dissolve.
    // Skips the GPGPU compute, the WebGL draw, and 6 layout reads per frame.
    const gridExcited = (this.gridVariable.material.uniforms.uMouseMove.value as number) > 0.001;
    const busy =
      performance.now() < this.wakeUntil ||
      gridExcited ||
      this.medias.some((media) => media.isHoverActive() || media.isDissolving());
    if (!busy) return;

    this.updateHover();
    this.stepSimulation();
    const grid = this.gridTexture;
    this.medias.forEach((media) => {
      media.setDisplacement(grid);
      media.updateScroll(scroll);
      media.updateHover();
    });
    this.renderer.render(this.scene, this.camera);
  }
}
