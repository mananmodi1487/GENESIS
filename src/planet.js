import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SOURCES, buildGibsUrl } from './data.js';

const RADIUS = 4;
const vectorFor = (latitude, longitude, radius = RADIUS) => {
  const phi = (90 - latitude) * Math.PI / 180;
  const theta = (longitude + 180) * Math.PI / 180;
  return new THREE.Vector3(-radius * Math.sin(phi) * Math.cos(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.sin(theta));
};

function utcDateOffset(daysAgo) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - daysAgo);
  return date.toISOString().slice(0, 10);
}

function loadImageTexture(url) {
  return new Promise((resolve, reject) => {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(url, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      resolve(texture);
    }, undefined, reject);
  });
}

export class EarthGlobe {
  constructor(container, onSelect, onImagery) {
    this.container = container;
    this.onSelect = onSelect;
    this.onImagery = onImagery;
    this.width = Math.max(1, container.clientWidth);
    this.height = Math.max(1, container.clientHeight);
    this.markerObjects = [];
    this.pointer = new THREE.Vector2();
    this.raycaster = new THREE.Raycaster();
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#050a10');
    this.camera = new THREE.PerspectiveCamera(36, this.width / this.height, 0.1, 100);
    this.camera.position.set(0, 0.65, 12.2);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    this.renderer.setSize(this.width, this.height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.container.appendChild(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = 5.1;
    this.controls.maxDistance = 20;
    this.controls.rotateSpeed = 0.42;
    this.controls.zoomSpeed = 0.72;
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.0));
    const sun = new THREE.DirectionalLight(0xffffff, 2.15);
    sun.position.set(5, 3, 8);
    this.scene.add(sun);
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 112, 80), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.98, metalness: 0 }));
    this.scene.add(this.earth);
    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(RADIUS * 1.018, 96, 64),
      new THREE.MeshBasicMaterial({ color: 0x5f9ebc, transparent: true, opacity: 0.12, side: THREE.BackSide, depthWrite: false }),
    );
    this.scene.add(atmosphere);
    this.eventGroup = new THREE.Group();
    this.locationGroup = new THREE.Group();
    this.scene.add(this.eventGroup, this.locationGroup);
    this.locationMaterial = new THREE.MeshBasicMaterial({ color: 0x9fe8cf });
    this.rings = new THREE.Group();
    this.scene.add(this.rings);
    this._bind();
    this.resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.resize()) : null;
    this.resizeObserver?.observe(container);
    this.running = true;
    this._animate();
  }

  async loadImagery() {
    const dates = [2, 3, 4, 5, 6, 7].map(utcDateOffset);
    let lastError = null;
    for (const date of dates) {
      try {
        const response = await fetch(buildGibsUrl(date), { mode: 'cors', cache: 'force-cache' });
        if (!response.ok) throw new Error('NASA GIBS HTTP ' + response.status);
        const type = response.headers.get('content-type') || '';
        if (!type.startsWith('image/')) throw new Error('NASA GIBS returned no image for ' + date);
        const bitmap = await createImageBitmap(await response.blob());
        const texture = new THREE.Texture(bitmap);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        texture.needsUpdate = true;
        this._setEarthTexture(texture);
        this.onImagery?.({ mode: 'current', date, label: 'MODIS TERRA TRUE COLOUR' });
        return;
      } catch (error) {
        lastError = error;
      }
    }
    try {
      const texture = await loadImageTexture(SOURCES.blueMarble);
      this._setEarthTexture(texture);
      this.onImagery?.({ mode: 'archive', date: '2001 COMPOSITE', label: 'NASA BLUE MARBLE ARCHIVE' });
    } catch (error) {
      this.onImagery?.({ mode: 'error', error: lastError || error });
      throw lastError || error;
    }
  }

  _setEarthTexture(texture) {
    const previous = this.earth.material.map;
    this.earth.material.map = texture;
    this.earth.material.color.set(0xffffff);
    this.earth.material.needsUpdate = true;
    if (previous) previous.dispose();
  }

  addEvents(events) {
    for (const child of [...this.eventGroup.children]) {
      this.eventGroup.remove(child);
      child.geometry?.dispose();
      child.material?.dispose();
    }
    this.markerObjects = [];
    for (const event of events) {
      if (!Number.isFinite(event.latitude) || !Number.isFinite(event.longitude)) continue;
      const ids = (event.categories || []).map((category) => category.id);
      const color = ids.includes('volcanoes') ? 0xffb05f :
        ids.includes('wildfires') ? 0xff735d :
        ids.includes('severeStorms') ? 0x8bc8ff :
        ids.includes('floods') ? 0x5fd1d0 : 0xe7c68b;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.052, 12, 10),
        new THREE.MeshBasicMaterial({ color }),
      );
      mesh.position.copy(vectorFor(event.latitude, event.longitude, RADIUS * 1.008));
      mesh.userData = { kind: 'event', id: event.id };
      this.eventGroup.add(mesh);
      this.markerObjects.push(mesh);
    }
  }

  setLocation(latitude, longitude) {
    for (const child of [...this.locationGroup.children]) {
      this.locationGroup.remove(child);
      child.geometry?.dispose();
    }
    for (const child of [...this.rings.children]) {
      this.rings.remove(child);
      child.geometry?.dispose();
      child.material?.dispose();
    }
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    const position = vectorFor(latitude, longitude, RADIUS * 1.018);
    const marker = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), this.locationMaterial);
    marker.position.copy(position);
    marker.userData = { kind: 'location' };
    this.locationGroup.add(marker);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.105, 0.145, 40),
      new THREE.MeshBasicMaterial({ color: 0x9fe8cf, transparent: true, opacity: 0.86, side: THREE.DoubleSide }),
    );
    ring.position.copy(position.clone().multiplyScalar(1.003));
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), position.clone().normalize());
    this.rings.add(ring);
  }

  focus(latitude, longitude) {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    const direction = vectorFor(latitude, longitude, 1).normalize();
    this.controls.target.set(0, 0, 0);
    this.camera.position.copy(direction.multiplyScalar(11.8));
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 0, 0);
    this.controls.update();
  }

  reset() {
    this.controls.target.set(0, 0, 0);
    this.camera.position.set(0, 0.65, 12.2);
    this.camera.up.set(0, 1, 0);
    this.controls.update();
  }

  _bind() {
    this.pointerDown = (event) => {
      if (event.button !== 0) return;
      this.down = { x: event.clientX, y: event.clientY };
    };
    this.pointerUp = (event) => {
      if (!this.down) return;
      const moved = Math.hypot(event.clientX - this.down.x, event.clientY - this.down.y);
      this.down = null;
      if (moved > 5) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.markerObjects, false);
      if (hits.length) this.onSelect?.(hits[0].object.userData.id);
    };
    this.renderer.domElement.addEventListener('pointerdown', this.pointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.pointerUp);
  }

  resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  _animate = () => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this._animate);
    this.controls.update();
    this.rings.rotation.z += 0.0018;
    this.renderer.render(this.scene, this.camera);
  };

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.resizeObserver?.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.pointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.pointerUp);
    this.controls.dispose();
    this.scene.traverse((object) => {
      object.geometry?.dispose?.();
      if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
      else object.material?.dispose?.();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
