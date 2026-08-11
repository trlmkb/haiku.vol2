// Two effects on one plane:
//  1. Scroll pixel-dissolve  — Codrops "WebGL Pixel Effect on Scroll" (uProgress).
//  2. Hover grid-distortion  — Codrops "Grid Displacement Texture" (uDisplacement,
//     a GPU-simulated field that follows the cursor) with a chromatic RGB shift.
// They are mostly temporally separate: an image dissolves in as it scrolls past,
// then reacts to the pointer once it's settled in view.

export const vertexShader = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  }
`;

// Runs inside GPUComputationRenderer, which injects the `uGrid` sampler
// (previous frame) and a `resolution` define.
export const simulationFragmentShader = /* glsl */ `
  uniform vec2 uMouse;
  uniform vec2 uDeltaMouse;
  uniform float uMouseMove;
  uniform float uGridSize;
  uniform float uRelaxation;
  uniform float uDistance;

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec4 color = texture2D(uGrid, uv);

    float dist = distance(uv, uMouse);
    dist = 1.0 - smoothstep(0.0, uDistance / uGridSize, dist);

    color.rg += uDeltaMouse * dist;
    color.rg *= min(uRelaxation, uMouseMove);

    gl_FragColor = color;
  }
`;

export const fragmentShader = /* glsl */ `
  uniform sampler2D uTexture;
  varying vec2 vUv;

  uniform vec2 uResolution;
  uniform vec2 uContainerRes;
  uniform float uProgress;
  uniform vec3 uColor;
  uniform float uGridSize;

  uniform sampler2D uDisplacement;
  uniform float uHover;

  float random(vec2 st) {
    return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453123);
  }

  vec2 squaresGrid(vec2 inUv) {
    float containerAspectX = uResolution.x / uResolution.y;
    float containerAspectY = uResolution.y / uResolution.x;
    vec2 ratio = vec2(
      min(containerAspectX, 1.0),
      min(containerAspectY, 1.0)
    );
    return vec2(
      inUv.x * ratio.x + (1.0 - ratio.x) * 0.5,
      inUv.y * ratio.y + (1.0 - ratio.y) * 0.5
    );
  }

  void main() {
    float imageAspectX = uResolution.x / uResolution.y;
    float imageAspectY = uResolution.y / uResolution.x;
    float containerAspectX = uContainerRes.x / uContainerRes.y;
    float containerAspectY = uContainerRes.y / uContainerRes.x;

    vec2 ratio = vec2(
      min(containerAspectX / imageAspectX, 1.0),
      min(containerAspectY / imageAspectY, 1.0)
    );
    vec2 coverUvs = vec2(
      vUv.x * ratio.x + (1.0 - ratio.x) * 0.5,
      vUv.y * ratio.y + (1.0 - ratio.y) * 0.5
    );

    // --- Hover grid distortion (square-fit sample of the displacement field) ---
    vec2 squareForDisp = squaresGrid(coverUvs);
    vec4 disp = texture2D(uDisplacement, squareForDisp) * uHover;
    vec2 distortedUvs = coverUvs - disp.rg * 0.01;
    vec2 shift = disp.rg * 0.001;
    float dStrength = clamp(length(disp.rg), 0.0, 2.0);

    // --- Pixel-dissolve grid (stable, based on undistorted cover uvs) ---
    vec2 squareUvs = squaresGrid(coverUvs);
    float gridSize = floor(uContainerRes.x / uGridSize);
    vec2 grid = vec2(
      floor(squareUvs.x * gridSize) / gridSize,
      floor(squareUvs.y * gridSize) / gridSize
    );
    vec4 gridTexture = vec4(uColor, 0.0);

    float height = 0.2;
    float progress = (1.0 + height) - (uProgress * (1.0 + height + height));

    float dist = 1.0 - distance(grid.y, progress);
    float clampedDist = smoothstep(height, 0.0, distance(grid.y, progress));
    float randDist = step(1.0 - height * random(grid), dist);
    dist = step(1.0 - height, dist);
    float rand = random(grid);
    float alpha = max(0.0, dist * (clampedDist + rand - 0.5 * (1.0 - randDist)));
    gridTexture.a = alpha;

    // Image sample with chromatic aberration (only meaningful while hovered).
    vec4 texColor;
    texColor.r = texture2D(uTexture, distortedUvs + shift * (1.0 + dStrength * 0.25)).r;
    texColor.g = texture2D(uTexture, distortedUvs + shift * (1.0 + dStrength * 2.0)).g;
    texColor.b = texture2D(uTexture, distortedUvs + shift * (1.0 + dStrength * 1.5)).b;
    texColor.a = 1.0;

    // Reveal below the dissolve sweep line.
    texColor.rgba *= step(progress, grid.y);

    gl_FragColor = mix(texColor, gridTexture, gridTexture.a);
  }
`;
