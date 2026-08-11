import * as THREE from 'three';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { Position, Size } from './types';
import { vertexShader, fragmentShader } from './shaders';

interface Props {
  element: HTMLImageElement;
  scene: THREE.Scene;
  sizes: Size;
}

/**
 * One photo rendered as a WebGL plane that mirrors its (opacity:0) <img> box.
 * The plane is positioned from the element's bounds, then translated by the
 * smooth-scroll delta each frame. A scroll-progress uniform drives the pixel
 * dissolve. Faithful port of the Codrops demo's Media class.
 */
export default class Media {
  private readonly element: HTMLImageElement;
  private readonly scene: THREE.Scene;
  private sizes: Size;

  private readonly material: THREE.ShaderMaterial;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  private nodeDimensions: Size = { width: 0, height: 0 };
  private meshDimensions: Size = { width: 0, height: 0 };
  private meshPosition: Position = { x: 0, y: 0 };
  private elementBounds: DOMRect;

  private currentScroll = 0;
  private lastScroll = 0;
  private scrollTween: gsap.core.Tween | null = null;

  private hover = 0;
  private targetHover = 0;

  private loaded = false;

  /** Called once the texture is ready, so the render loop can wake to show it. */
  onReady: (() => void) | null = null;

  constructor({ element, scene, sizes }: Props) {
    this.element = element;
    this.scene = scene;
    this.sizes = sizes;

    this.geometry = new THREE.PlaneGeometry(1, 1, 1, 1);
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      uniforms: {
        uTexture: new THREE.Uniform(null),
        uResolution: new THREE.Uniform(new THREE.Vector2(0, 0)),
        uContainerRes: new THREE.Uniform(new THREE.Vector2(0, 0)),
        uProgress: new THREE.Uniform(0),
        uGridSize: new THREE.Uniform(20),
        uColor: new THREE.Uniform(new THREE.Color('#d8cfc0')),
        uDisplacement: new THREE.Uniform(null),
        uHover: new THREE.Uniform(0),
      },
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);

    this.elementBounds = this.element.getBoundingClientRect();
    this.setNodeBounds();
    this.setMeshDimensions();
    this.setMeshPosition();

    // Hidden until its texture is lazy-loaded (see load()/observeLoad()).
    this.mesh.visible = false;
    this.scene.add(this.mesh);
  }

  private setNodeBounds(): void {
    this.elementBounds = this.element.getBoundingClientRect();
    this.nodeDimensions = {
      width: this.elementBounds.width,
      height: this.elementBounds.height,
    };
  }

  private setMeshDimensions(): void {
    this.meshDimensions = {
      width: (this.nodeDimensions.width * this.sizes.width) / window.innerWidth,
      height: (this.nodeDimensions.height * this.sizes.height) / window.innerHeight,
    };
    this.mesh.scale.x = this.meshDimensions.width;
    this.mesh.scale.y = this.meshDimensions.height;
  }

  private setMeshPosition(): void {
    this.meshPosition = {
      x: (this.elementBounds.left * this.sizes.width) / window.innerWidth,
      y: (-this.elementBounds.top * this.sizes.height) / window.innerHeight,
    };
    this.meshPosition.x -= this.sizes.width / 2;
    this.meshPosition.x += this.meshDimensions.width / 2;
    this.meshPosition.y -= this.meshDimensions.height / 2;
    this.meshPosition.y += this.sizes.height / 2;

    this.mesh.position.x = this.meshPosition.x;
    this.mesh.position.y = this.meshPosition.y;
  }

  /** Load the texture once. Reveals the plane when ready. */
  load(): void {
    if (this.loaded) return;
    this.loaded = true;
    this.material.uniforms.uTexture.value = new THREE.TextureLoader().load(
      this.element.src,
      (texture) => {
        const image = texture.image as HTMLImageElement;
        (this.material.uniforms.uResolution.value as THREE.Vector2).set(
          image.naturalWidth,
          image.naturalHeight,
        );
        (this.material.uniforms.uContainerRes.value as THREE.Vector2).set(
          this.nodeDimensions.width,
          this.nodeDimensions.height,
        );
        this.mesh.visible = true;
        this.onReady?.();
      },
    );
  }

  /** True while the hover distortion is easing in or out (keeps the loop awake). */
  isHoverActive(): boolean {
    return this.hover > 0.001 || this.targetHover > 0.001;
  }

  /** True while the scroll pixel-dissolve tween is playing. */
  isDissolving(): boolean {
    return this.scrollTween?.isActive() ?? false;
  }

  updateScroll(scrollY: number): void {
    this.currentScroll = (-scrollY * this.sizes.height) / window.innerHeight;
    const deltaScroll = this.currentScroll - this.lastScroll;
    this.lastScroll = this.currentScroll;

    this.meshPosition.y -= deltaScroll;
    this.mesh.position.y = this.meshPosition.y;
  }

  /** Live on-screen box of the source element (reflects the smooth-scroll transform). */
  getRect(): DOMRect {
    return this.element.getBoundingClientRect();
  }

  setHoverTarget(value: number): void {
    this.targetHover = value;
  }

  setDisplacement(texture: THREE.Texture): void {
    this.material.uniforms.uDisplacement.value = texture;
  }

  /** Ease the hover amount toward its target each frame. */
  updateHover(): void {
    this.hover += (this.targetHover - this.hover) * 0.12;
    this.material.uniforms.uHover.value = this.hover;
  }

  observe(): void {
    this.scrollTween = gsap.to(this.material.uniforms.uProgress, {
      value: 1,
      scrollTrigger: {
        trigger: this.element,
        start: 'top bottom',
        end: 'bottom top',
        toggleActions: 'play reset restart reset',
      },
      duration: 1.6,
      ease: 'linear',
    });
  }

  onResize(sizes: Size): void {
    this.sizes = sizes;
    this.setNodeBounds();
    this.setMeshDimensions();
    this.setMeshPosition();
    (this.material.uniforms.uContainerRes.value as THREE.Vector2).set(
      this.nodeDimensions.width,
      this.nodeDimensions.height,
    );
  }

  destroy(): void {
    this.scrollTween?.scrollTrigger?.kill();
    this.scrollTween?.kill();
    this.scene.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}
