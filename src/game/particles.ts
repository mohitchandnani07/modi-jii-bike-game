import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  scaleStart: number;
  scaleEnd: number;
}

export class ParticlePool {
  private particles: Particle[] = [];
  private cursor = 0;
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene, maxCount = 110) {
    this.scene = scene;
    const geo = new THREE.BoxGeometry(0.26, 0.26, 0.26);

    for (let i = 0; i < maxCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        gravity: 0,
        scaleStart: 1,
        scaleEnd: 0,
      });
    }
  }

  public spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: string | number,
    life = 0.5,
    scaleStart = 1,
    scaleEnd = 0.1,
    gravity = 0
  ): void {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % this.particles.length;

    p.mesh.visible = true;
    p.mesh.position.set(x, y, z);
    p.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    p.mesh.scale.setScalar(scaleStart);
    const mat = p.mesh.material as THREE.MeshBasicMaterial;
    mat.color.set(color);
    mat.opacity = 1;

    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.gravity = gravity;
    p.scaleStart = scaleStart;
    p.scaleEnd = scaleEnd;
  }

  public burstImpact(x: number, y: number, z: number, color = '#ffbe0b', count = 16): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 9;
      this.spawn(
        x,
        y,
        z,
        Math.cos(a) * spd,
        3 + Math.random() * 6,
        Math.sin(a) * spd,
        i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? color : '#ff4d00',
        0.45 + Math.random() * 0.25,
        1.1,
        0.05,
        -18
      );
    }
  }

  public burstConfetti(x: number, y: number, z: number, count = 28): void {
    const cols = ['#ff7b00', '#ffffff', '#138808', '#facc15', '#00f5d4', '#ff2e63'];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 10;
      this.spawn(
        x + (Math.random() - 0.5) * 3,
        y + Math.random() * 2,
        z + (Math.random() - 0.5) * 2,
        Math.cos(a) * spd,
        6 + Math.random() * 8,
        Math.sin(a) * spd,
        cols[i % cols.length],
        1.1 + Math.random() * 0.6,
        1.2,
        0.4,
        -12
      );
    }
  }

  public update(dt: number): void {
    for (const p of this.particles) {
      if (!p.mesh.visible) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += 6 * dt;
      p.mesh.rotation.y += 5 * dt;

      const t = 1 - p.life / p.maxLife;
      const s = p.scaleStart + (p.scaleEnd - p.scaleStart) * t;
      p.mesh.scale.setScalar(Math.max(0.01, s));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
    }
  }

  public clear(): void {
    for (const p of this.particles) {
      p.mesh.visible = false;
      p.life = 0;
    }
  }
}
