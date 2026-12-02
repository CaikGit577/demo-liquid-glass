import * as THREE from 'three';
import refractionFragment from './shaders/refraction.glsl?raw';

/* ---------------------------------------------------------------------------
   Tres variantes del mismo material físico.
   Todos los rasgos que activan defines (iridescence, clearcoat, dispersion,
   thickness) se mantienen por encima de cero en las tres: así el shader se
   compila una sola vez y la secuencia nunca provoca un tirón de recompilación.
   ------------------------------------------------------------------------- */

const VARIANTS = [
  {
    name: 'frost',
    transmission: 0.9,
    ior: 1.32,
    roughness: 0.34,
    thickness: 1.5,
    dispersion: 0.3,
    iridescence: 0.12,
    iridescenceIOR: 1.25,
    clearcoat: 0.5,
    clearcoatRoughness: 0.4,
    specularIntensity: 0.75,
    envMapIntensity: 1.1,
    attenuationDistance: 2.6,
    attenuationColor: 0xcfe8ff,
  },
  {
    name: 'crystal',
    transmission: 1,
    ior: 1.55,
    roughness: 0.05,
    thickness: 2.4,
    dispersion: 0.85,
    iridescence: 0.28,
    iridescenceIOR: 1.4,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    specularIntensity: 1,
    envMapIntensity: 1.6,
    attenuationDistance: 4,
    attenuationColor: 0xe8f6ff,
  },
  {
    name: 'prism',
    transmission: 0.97,
    ior: 1.9,
    roughness: 0.12,
    thickness: 3.2,
    dispersion: 2.6,
    iridescence: 1,
    iridescenceIOR: 1.7,
    clearcoat: 0.8,
    clearcoatRoughness: 0.18,
    specularIntensity: 1,
    envMapIntensity: 1.9,
    attenuationDistance: 5,
    attenuationColor: 0xffd9f2,
  },
];

const BACKDROP_VERTEX = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const mix = (a, b, t) => a + (b - a) * t;

function createEnvironment(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#241a4d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const blobs = [
    [150, 160, 330, 'rgba(255, 46, 136, 0.95)'],
    [520, 120, 380, 'rgba(122, 43, 255, 0.9)'],
    [840, 250, 320, 'rgba(0, 212, 255, 0.88)'],
    [360, 420, 260, 'rgba(255, 183, 3, 0.72)'],
    [740, 430, 240, 'rgba(0, 255, 196, 0.55)'],
  ];

  for (const [x, y, radius, color] of blobs) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // Horizonte claro: da un reflejo continuo en el borde superior del vidrio.
  const horizon = ctx.createLinearGradient(0, 0, 0, canvas.height * 0.45);
  horizon.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
  horizon.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = horizon;
  ctx.fillRect(0, 0, canvas.width, canvas.height * 0.45);

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const environment = pmrem.fromEquirectangular(texture).texture;

  texture.dispose();
  pmrem.dispose();

  return environment;
}

export function createScene(canvas, options = {}) {
  if (!canvas) throw new Error('createScene necesita un canvas');

  let frozen = Boolean(options.frozen);
  let progress = 0;
  let target = 0;
  let elapsed = 0;
  let rafId = 0;
  let lastFrame = 0;
  let lastDraw = 0;
  let frameInterval = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

  const perf = { frames: 0, total: 0 };

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  if ('transmissionResolutionScale' in renderer) {
    renderer.transmissionResolutionScale = 0.5;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x191340);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 30);
  camera.position.set(0, 0, 5.4);

  // Fondo a pantalla completa: un solo draw call, sin texturas externas.
  const backdropUniforms = {
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uProgress: { value: 0 },
  };
  const backdropMaterial = new THREE.ShaderMaterial({
    uniforms: backdropUniforms,
    vertexShader: BACKDROP_VERTEX,
    fragmentShader: refractionFragment,
    depthWrite: false,
    depthTest: false,
  });
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), backdropMaterial);
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1000;
  scene.add(backdrop);

  const environment = createEnvironment(renderer);
  scene.environment = environment;

  const prepared = VARIANTS.map((variant) => ({
    ...variant,
    attenuation: new THREE.Color(variant.attenuationColor),
  }));

  const geometry = new THREE.TorusKnotGeometry(1.06, 0.36, 190, 30, 2, 3);
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0,
    transmission: prepared[0].transmission,
    thickness: prepared[0].thickness,
    ior: prepared[0].ior,
    roughness: prepared[0].roughness,
    dispersion: prepared[0].dispersion,
    iridescence: prepared[0].iridescence,
    iridescenceIOR: prepared[0].iridescenceIOR,
    iridescenceThicknessRange: [120, 420],
    clearcoat: prepared[0].clearcoat,
    clearcoatRoughness: prepared[0].clearcoatRoughness,
    specularIntensity: prepared[0].specularIntensity,
    envMapIntensity: prepared[0].envMapIntensity,
    attenuationColor: prepared[0].attenuation.clone(),
    attenuationDistance: prepared[0].attenuationDistance,
    envMap: environment,
    transparent: false,
    side: THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);

  const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };

  function onPointerMove(event) {
    pointer.targetX = (event.clientX / window.innerWidth - 0.5) * 2;
    pointer.targetY = (event.clientY / window.innerHeight - 0.5) * 2;
  }

  function applyProgress(p) {
    const scaled = clamp01(p) * (prepared.length - 1);
    const index = Math.min(Math.floor(scaled), prepared.length - 2);
    const t = scaled - index;
    const a = prepared[index];
    const b = prepared[index + 1];

    material.transmission = mix(a.transmission, b.transmission, t);
    material.ior = mix(a.ior, b.ior, t);
    material.roughness = mix(a.roughness, b.roughness, t);
    material.thickness = mix(a.thickness, b.thickness, t);
    material.dispersion = mix(a.dispersion, b.dispersion, t);
    material.iridescence = mix(a.iridescence, b.iridescence, t);
    material.iridescenceIOR = mix(a.iridescenceIOR, b.iridescenceIOR, t);
    material.clearcoat = mix(a.clearcoat, b.clearcoat, t);
    material.clearcoatRoughness = mix(a.clearcoatRoughness, b.clearcoatRoughness, t);
    material.specularIntensity = mix(a.specularIntensity, b.specularIntensity, t);
    material.envMapIntensity = mix(a.envMapIntensity, b.envMapIntensity, t);
    material.attenuationDistance = mix(a.attenuationDistance, b.attenuationDistance, t);
    material.attenuationColor.copy(a.attenuation).lerp(b.attenuation, t);
    backdropUniforms.uProgress.value = p;
  }

  function update(dt, time) {
    progress += (target - progress) * Math.min(1, dt * 6);

    pointer.x += (pointer.targetX - pointer.x) * Math.min(1, dt * 2.6);
    pointer.y += (pointer.targetY - pointer.y) * Math.min(1, dt * 2.6);

    camera.position.x = pointer.x * 0.24;
    camera.position.y = pointer.y * -0.18;
    camera.lookAt(0, 0, 0);

    mesh.rotation.set(
      -0.34 + Math.sin(time * 0.22) * 0.06 + progress * 0.26,
      0.55 + time * 0.11 + progress * 1.3,
      0.18 + progress * 0.5
    );

    backdropUniforms.uTime.value = time;
    applyProgress(progress);
  }

  function drawStatic() {
    pointer.x = 0;
    pointer.y = 0;
    pointer.targetX = 0;
    pointer.targetY = 0;
    update(0.016, 0);
    renderer.render(scene, camera);
  }

  function degrade() {
    if (dpr > 1.01) {
      dpr = Math.max(1, dpr - 0.2);
      renderer.setPixelRatio(dpr);
      return;
    }
    if (frameInterval === 0) {
      frameInterval = 1000 / 30;
    }
  }

  function tick(now) {
    rafId = requestAnimationFrame(tick);

    if (document.hidden) {
      lastFrame = now;
      return;
    }

    const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0.016;
    lastFrame = now;

    if (frameInterval > 0 && now - lastDraw < frameInterval - 1) return;
    lastDraw = now;
    elapsed += dt;

    const start = performance.now();
    update(dt, elapsed);
    renderer.render(scene, camera);
    const cost = performance.now() - start;

    perf.frames += 1;
    perf.total += cost;
    if (perf.frames >= 45) {
      const average = perf.total / perf.frames;
      perf.frames = 0;
      perf.total = 0;
      if (average > 11) degrade();
    }
  }

  function start() {
    if (rafId || frozen) return;
    lastFrame = 0;
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  function resize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const maxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    dpr = Math.min(dpr, maxDpr);

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);

    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    backdropUniforms.uResolution.value.set(width, height);

    const wide = width >= 1000;
    mesh.position.set(wide ? 1.06 : 0, wide ? 0.08 : 0.3, 0);
    mesh.scale.setScalar(wide ? 1 : 0.72);

    if (frozen) drawStatic();
  }

  function setProgress(p) {
    progress = clamp01(p);
    target = progress;
    if (frozen) drawStatic();
  }

  function setVariant(index) {
    const safe = Math.max(0, Math.min(VARIANTS.length - 1, index));
    target = safe / (VARIANTS.length - 1);
    if (frozen) {
      progress = target;
      drawStatic();
    }
  }

  function setFrozen(value) {
    const next = Boolean(value);
    if (next === frozen) return;
    frozen = next;

    if (frozen) {
      stop();
      drawStatic();
    } else {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      start();
    }
  }

  function dispose() {
    stop();
    window.removeEventListener('pointermove', onPointerMove);
    geometry.dispose();
    material.dispose();
    backdrop.geometry.dispose();
    backdropMaterial.dispose();
    environment.dispose();
    renderer.dispose();
  }

  function onContextLost(event) {
    event.preventDefault();
    stop();
  }

  function onContextRestored() {
    start();
  }

  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  if (!frozen) {
    window.addEventListener('pointermove', onPointerMove, { passive: true });
  }

  resize();
  applyProgress(0);

  if (frozen) {
    drawStatic();
  } else {
    start();
  }

  return {
    setProgress,
    setVariant,
    setFrozen,
    resize,
    dispose,
  };
}
