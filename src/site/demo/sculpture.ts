import { gsap } from 'gsap';
import {
  BoxGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial,
  OrthographicCamera, PCFShadowMap, PlaneGeometry, Scene, ShadowMaterial, WebGLRenderer,
} from 'three';

/** A stage prop for the public demo. It draws only when scroll or size changes. */
export function mountDemoSculpture(host: HTMLElement): (() => void) | undefined {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      alpha: true, antialias: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true,
    });
  } catch {
    return;
  }

  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new OrthographicCamera(-3, 3, 2, -2, 0.1, 22);
  camera.position.set(4.2, 4, 6.1);
  camera.lookAt(0, 0.25, 0);
  scene.add(new HemisphereLight(0xfff5e4, 0x5b8094, 1.45));
  const key = new DirectionalLight(0xfff0d8, 2.1);
  key.position.set(1.5, 4, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  key.shadow.camera.left = -3.1;
  key.shadow.camera.right = 3.1;
  key.shadow.camera.top = 2.4;
  key.shadow.camera.bottom = -2.4;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.035;
  scene.add(key);

  const platform = new Mesh(new PlaneGeometry(9, 7), new ShadowMaterial({ opacity: 0.16 }));
  platform.rotation.x = -Math.PI / 2;
  platform.receiveShadow = true;
  scene.add(platform);

  const geometry = new BoxGeometry(2.65, 0.115, 1.43);
  const ruleGeometry = new BoxGeometry(1, 0.009, 0.035);
  const ruleMaterial = new MeshStandardMaterial({ color: 0x365d72, roughness: 0.82 });
  const materials = [0x91b1b5, 0xadc9bf, 0xffead3].map((color) => new MeshStandardMaterial({ color, roughness: 0.72 }));
  const layers = new Group();
  scene.add(layers);
  const plates = materials.map((material, index) => {
    const item = new Group();
    item.position.y = 0.07 + index * 0.146;
    const plate = new Mesh(geometry, material);
    plate.castShadow = plate.receiveShadow = true;
    item.add(plate);
    const mark = new Mesh(ruleGeometry, ruleMaterial);
    mark.scale.x = 0.46;
    mark.position.set(-0.79, 0.061, -0.29);
    item.add(mark);
    for (let line = 0; line < 3; line += 1) {
      const rule = new Mesh(ruleGeometry, ruleMaterial);
      rule.scale.x = 1.59 - 0.19 * line;
      rule.position.set(0.04 - 0.095 * line, 0.061, -0.04 + 0.19 * line);
      item.add(rule);
    }
    layers.add(item);
    return item;
  });
  const motion = gsap.timeline({ paused: true, defaults: { duration: 1, ease: 'power2.inOut' } });
  for (const [index, plate] of plates.entries()) {
    motion.fromTo(plate.position, { x: [0.32, -0.24, 0.19][index]! }, { x: 0 }, 0)
      .fromTo(plate.rotation, { y: [-0.18, 0.15, -0.11][index]! }, { y: 0 }, 0);
  }
  motion.to(layers.position, { z: 0.22 }, 0);

  let disposed = false;
  let frame = 0;
  let visible = true;
  const render = () => {
    frame = 0;
    if (!visible) return;
    const { top, height } = host.getBoundingClientRect();
    motion.progress(gsap.utils.clamp(0, 1, (74 - top) / Math.max(100, height * 0.72)));
    renderer.render(scene, camera);
  };
  const update = () => {
    if (visible && frame === 0) frame = requestAnimationFrame(render);
  };
  const resize = () => {
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (!width || !height) return;
    camera.left = -1.64 * width / height;
    camera.right = -camera.left;
    camera.top = 1.64;
    camera.bottom = -1.64;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    update();
  };
  const size = new ResizeObserver(resize);
  const exposure = new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting);
    if (visible) update();
  });
  const lost = () => destroy();
  const canvas = renderer.domElement;
  function destroy() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    size.disconnect();
    exposure.disconnect();
    window.removeEventListener('scroll', update);
    canvas.removeEventListener('webglcontextlost', lost);
    motion.kill();
    geometry.dispose();
    ruleGeometry.dispose();
    ruleMaterial.dispose();
    for (const material of materials) material.dispose();
    platform.geometry.dispose();
    platform.material.dispose();
    key.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    delete host.dataset.sculptureReady;
  }

  host.append(canvas);
  host.dataset.sculptureReady = '';
  canvas.addEventListener('webglcontextlost', lost, { once: true });
  size.observe(host);
  exposure.observe(host);
  window.addEventListener('scroll', update, { passive: true });
  resize();
  return destroy;
}
