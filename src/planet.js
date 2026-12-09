import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { seededRandom } from './simulation.js';

const PLANET_RADIUS = 4;
const vertexShader = `
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vWorldPosition;
  void main() {
    vNormal = normalize(mat3(modelMatrix) * normal);
    vPosition = normalize(position);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const fragmentShader = `
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vWorldPosition;
  uniform float uTime;
  uniform float uNight;
  uniform float uSystems;
  uniform vec3 uLightDirection;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(.1, .2, .3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0;
    float a = .56;
    for (int i = 0; i < 5; i++) { v += noise(p) * a; p *= 2.03; a *= .5; }
    return v;
  }
  void main() {
    vec3 p = normalize(vPosition);
    float terrain = fbm(p * 4.6 + vec3(.0, .0, .0));
    float detail = fbm(p * 17.0 + vec3(1.7, 0.3, 2.1));
    float ridge = smoothstep(.465, .49, terrain + detail * .14);
    float coast = smoothstep(.445, .475, terrain + detail * .14);
    vec3 oceanDeep = vec3(.018, .075, .11);
    vec3 oceanShallow = vec3(.035, .19, .22);
    vec3 lowland = vec3(.16, .34, .27);
    vec3 forest = vec3(.19, .42, .31);
    vec3 highland = vec3(.48, .52, .39);
    vec3 ice = vec3(.68, .76, .73);
    float height = terrain + detail * .14;
    vec3 surface = mix(oceanDeep, oceanShallow, coast * .78);
    surface = mix(surface, lowland, ridge);
    surface = mix(surface, forest, smoothstep(.49, .57, height));
    surface = mix(surface, highland, smoothstep(.61, .69, height) * ridge);
    float polar = smoothstep(.78, .96, abs(p.y));
    surface = mix(surface, ice, polar * ridge * .9);

    float cloud = fbm(p * 8.2 + vec3(uTime * .009, 4.0, uTime * .004));
    float cloudBand = smoothstep(.69, .78, cloud) * .16;
    surface = mix(surface, vec3(.78, .85, .82), cloudBand);

    vec3 n = normalize(vNormal);
    float diffuse = max(dot(n, normalize(uLightDirection)), 0.0);
    float terminator = smoothstep(-.22, .18, dot(n, normalize(uLightDirection)));
    float nightSide = 1.0 - terminator;
    vec3 night = surface * vec3(.13, .22, .28);
    float cityNoise = smoothstep(.62, .79, fbm(p * 58.0 + vec3(9.2, 2.0, 3.1)));
    vec3 cityLights = vec3(1.0, .58, .25) * cityNoise * nightSide * .85;
    vec3 lit = surface * (.22 + diffuse * .82);
    lit = mix(lit, night, nightSide * .88);
    lit += cityLights;

    float latitudeLines = smoothstep(.992, .998, abs(sin(p.y * 24.0)));
    float longitudeLines = smoothstep(.997, .999, abs(sin(atan(p.z, p.x) * 18.0)));
    float grid = max(latitudeLines, longitudeLines) * .09 * uSystems;
    lit += vec3(.18, .55, .49) * grid;

    float rim = pow(1.0 - max(dot(n, normalize(cameraPosition - vWorldPosition)), 0.0), 3.2);
    lit += vec3(.13, .48, .47) * rim * .38;
    lit = mix(lit, lit * vec3(.6, .88, 1.1), uNight);
    gl_FragColor = vec4(lit, 1.0);
  }
`;

const atmosphereVertex = `varying vec3 vNormal; void main(){ vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const atmosphereFragment = `varying vec3 vNormal; void main(){ float rim = pow(1.0 - abs(dot(normalize(vNormal), vec3(0.0,0.0,1.0))), 2.2); gl_FragColor = vec4(0.14,0.62,0.57,rim*0.23); }`;

function latLonToVector(latitude, longitude, radius) {
  const phi = (90 - latitude) * Math.PI / 180;
  const theta = (longitude + 180) * Math.PI / 180;
  return new THREE.Vector3(-radius * Math.sin(phi) * Math.cos(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.sin(theta));
}

export class PlanetView {
  constructor(container, simulation, onSelect) {
    this.container = container;
    this.simulation = simulation;
    this.onSelect = onSelect;
    this.width = container.clientWidth;
    this.height = container.clientHeight;
    this.isNight = false;
    this.isSystems = false;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.selectables = [];
    this._clock = new THREE.Clock();
    this._frame = 0;
    this._buildScene();
    this._buildPlanet();
    this._buildStars();
    this._buildSettlements();
    this._buildAgents();
    this._bindEvents();
    this._animate();
  }

  _buildScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b10);
    this.camera = new THREE.PerspectiveCamera(38, this.width / this.height, 0.1, 300);
    this.camera.position.set(0, 1.2, 12.8);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(this.width, this.height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.domElement.className = 'planet-canvas';
    this.renderer.domElement.setAttribute('aria-label', 'Interactive procedural planet. Drag to rotate and select visible life forms.');
    this.container.prepend(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.045;
    this.controls.minDistance = 6.1;
    this.controls.maxDistance = 21;
    this.controls.enablePan = false;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.22;
    this.scene.add(new THREE.AmbientLight(0x6f8b96, 0.54));
    const key = new THREE.DirectionalLight(0xffe6c4, 2.6);
    key.position.set(-8, 4, 7);
    this.scene.add(key);
    const fill = new THREE.PointLight(0x4c9caa, 18, 35);
    fill.position.set(8, -4, -7);
    this.scene.add(fill);
    this.lightDirection = key.position.clone().normalize();
  }

  _buildPlanet() {
    this.planetGroup = new THREE.Group();
    this.scene.add(this.planetGroup);
    const geometry = new THREE.SphereGeometry(PLANET_RADIUS, 128, 128);
    this.planetMaterial = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uNight: { value: 0 },
        uSystems: { value: 0 },
        uLightDirection: { value: this.lightDirection },
      },
    });
    this.planet = new THREE.Mesh(geometry, this.planetMaterial);
    this.planetGroup.add(this.planet);

    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(PLANET_RADIUS * 1.055, 96, 96),
      new THREE.ShaderMaterial({ vertexShader: atmosphereVertex, fragmentShader: atmosphereFragment, transparent: true, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.planetGroup.add(atmosphere);
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(PLANET_RADIUS * 1.18, 64, 64),
      new THREE.MeshBasicMaterial({ color: 0x1f7f79, transparent: true, opacity: 0.035, side: THREE.BackSide, depthWrite: false }),
    );
    this.planetGroup.add(halo);
  }

  _buildStars() {
    const count = 1500;
    const random = seededRandom(0x186f);
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let index = 0; index < count; index += 1) {
      const radius = 28 + random() * 100;
      const theta = random() * Math.PI * 2;
      const phi = Math.acos(2 * random() - 1);
      positions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[index * 3 + 1] = radius * Math.cos(phi);
      positions[index * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
      sizes[index] = 0.35 + random() * 1.15;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    this.stars = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0x8fa9ad, size: 0.075, transparent: true, opacity: 0.7, sizeAttenuation: true }));
    this.scene.add(this.stars);
  }

  _buildSettlements() {
    this.settlementGroup = new THREE.Group();
    this.planetGroup.add(this.settlementGroup);
    this.settlementObjects = [];
    for (const settlement of this.simulation.settlements) {
      const position = latLonToVector(settlement.latitude, settlement.longitude, PLANET_RADIUS * 1.008);
      const marker = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), new THREE.MeshBasicMaterial({ color: 0xf1d49a }));
      marker.position.copy(position);
      marker.userData = { kind: 'settlement', id: settlement.id };
      this.settlementGroup.add(marker);
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.075, 0.095, 24), new THREE.MeshBasicMaterial({ color: 0xe6c78d, transparent: true, opacity: 0.52, side: THREE.DoubleSide }));
      halo.position.copy(position.clone().multiplyScalar(1.001));
      halo.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), position.clone().normalize());
      this.settlementGroup.add(halo);
      this.settlementObjects.push({ marker, halo, data: settlement });
      this.selectables.push(marker);
    }
  }

  _buildAgents() {
    this.agentGroup = new THREE.Group();
    this.planetGroup.add(this.agentGroup);
    this.agentObjects = [];
    const palette = { aeris: 0x9bdcc0, mycel: 0xc0a7ea, terran: 0xe7bd83 };
    const geometries = {
      aeris: new THREE.IcosahedronGeometry(0.023, 0),
      mycel: new THREE.OctahedronGeometry(0.026, 0),
      terran: new THREE.TetrahedronGeometry(0.026, 0),
    };
    for (const agent of this.simulation.agents) {
      const material = new THREE.MeshBasicMaterial({ color: palette[agent.species], transparent: true, opacity: 0.86 });
      const mesh = new THREE.Mesh(geometries[agent.species], material);
      mesh.position.copy(latLonToVector(agent.latitude, agent.longitude, PLANET_RADIUS * 1.012));
      mesh.userData = { kind: 'agent', id: agent.id };
      this.agentGroup.add(mesh);
      this.agentObjects.push({ mesh, data: agent });
      this.selectables.push(mesh);
    }
  }

  _bindEvents() {
    this._onResize = () => {
      const width = this.container.clientWidth;
      const height = this.container.clientHeight;
      if (!width || !height) return;
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height);
      this.width = width;
      this.height = height;
    };
    this._onPointerDown = (event) => {
      if (event.button !== 0) return;
      this._pointerDown = { x: event.clientX, y: event.clientY };
    };
    this._onPointerUp = (event) => {
      if (!this._pointerDown) return;
      const moved = Math.hypot(event.clientX - this._pointerDown.x, event.clientY - this._pointerDown.y);
      this._pointerDown = null;
      if (moved > 5) return;
      const bounds = this.renderer.domElement.getBoundingClientRect();
      this.pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
      this.pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.selectables, false);
      if (hits.length) this.onSelect?.(hits[0].object.userData);
    };
    this.renderer.domElement.addEventListener('pointerdown', this._onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('resize', this._onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this._onResize);
      this.resizeObserver.observe(this.container);
    }
  }

  update(delta = 0) {
    this.planetMaterial.uniforms.uTime.value += delta;
    this.planetMaterial.uniforms.uNight.value += ((this.isNight ? 1 : 0) - this.planetMaterial.uniforms.uNight.value) * 0.045;
    this.planetMaterial.uniforms.uSystems.value += ((this.isSystems ? 1 : 0) - this.planetMaterial.uniforms.uSystems.value) * 0.045;
  }

  sync(snapshot) {
    if (!snapshot) return;
    const agents = new Map(snapshot.agents.map((agent) => [agent.id, agent]));
    for (const object of this.agentObjects) {
      const data = agents.get(object.data.id);
      if (!data) continue;
      object.data = data;
      object.mesh.position.copy(latLonToVector(data.latitude, data.longitude, PLANET_RADIUS * 1.012));
      object.mesh.material.opacity = 0.42 + data.vitality * 0.5;
    }
    const settlements = new Map(snapshot.settlements.map((settlement) => [settlement.id, settlement]));
    for (const object of this.settlementObjects) {
      const data = settlements.get(object.data.id);
      if (data) object.data = data;
    }
  }

  setSimulation(simulation) {
    this.simulation = simulation;
    const disposedGeometry = new Set();
    const disposedMaterial = new Set();
    for (const group of [this.settlementGroup, this.agentGroup]) {
      if (!group) continue;
      group.traverse((object) => {
        if (object.geometry && !disposedGeometry.has(object.geometry)) {
          disposedGeometry.add(object.geometry);
          object.geometry.dispose();
        }
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (material && !disposedMaterial.has(material)) {
            disposedMaterial.add(material);
            material.dispose();
          }
        }
      });
      this.planetGroup.remove(group);
    }
    this.selectables = [];
    this._buildSettlements();
    this._buildAgents();
    this.sync(simulation.getSnapshot());
  }

  setView(view) {
    this.isNight = view === 'night';
    this.isSystems = view === 'systems';
  }

  focus(latitude, longitude, distance = 8.5) {
    const target = latLonToVector(latitude, longitude, PLANET_RADIUS);
    const direction = target.clone().normalize();
    this.controls.autoRotate = false;
    this.controls.target.copy(target.multiplyScalar(0.35));
    this.camera.position.copy(direction.multiplyScalar(distance)).add(this.controls.target);
    this.controls.update();
  }

  resetCamera() {
    this.controls.target.set(0, 0, 0);
    this.camera.position.set(0, 1.2, 12.8);
    this.controls.autoRotate = true;
    this.controls.update();
  }

  _animate() {
    this._raf = requestAnimationFrame(() => this._animate());
    const delta = Math.min(this._clock.getDelta(), 0.05);
    this.controls.update();
    this.update(delta);
    this.stars.rotation.y += delta * 0.0012;
    this.renderer.render(this.scene, this.camera);
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
    this.resizeObserver?.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this._onPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this._onPointerUp);
    this.controls.dispose();
    const geometries = new Set();
    const materials = new Set();
    this.scene.traverse((object) => {
      if (object.geometry && !geometries.has(object.geometry)) { geometries.add(object.geometry); object.geometry.dispose(); }
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) if (material && !materials.has(material)) { materials.add(material); material.dispose(); }
    });
    this.renderer.dispose();
    this.container.removeChild(this.renderer.domElement);
  }
}
