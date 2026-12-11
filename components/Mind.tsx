"use client";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import * as THREE from "three";
import type { Project, Task } from "@/lib/types";

export interface MindHandle {
  fire: (projectId: string | null) => void;
}

interface Props {
  projects: Project[];
  tasks: Task[];
  active: boolean;
  onPick: (id: string) => void;
}

interface Node {
  g: THREE.Group;
  halo: THREE.Sprite;
  ball: THREE.Mesh;
  line: THREE.Line;
  curve: THREE.QuadraticBezierCurve3;
  c: THREE.Color;
  s: number;
  target: number;
  bump: number;
}

export const Mind = forwardRef<MindHandle, Props>(function Mind({ projects, tasks, active, onPick }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<{
    sync: (p: Project[], t: Task[]) => void;
    fire: (id: string | null) => void;
    setActive: (v: boolean) => void;
  } | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useImperativeHandle(ref, () => ({ fire: (id) => api.current?.fire(id) }), []);

  useEffect(() => {
    const cv = canvas.current!;
    let R: THREE.WebGLRenderer;
    try {
      R = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true });
    } catch {
      return;
    }
    R.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const sc = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    cam.position.set(0, 0, 10.5);
    const root = new THREE.Group();
    sc.add(root);

    const gc = document.createElement("canvas");
    gc.width = gc.height = 128;
    const g = gc.getContext("2d")!;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.22, "rgba(255,255,255,.75)");
    gr.addColorStop(0.5, "rgba(255,255,255,.18)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(gc);

    const pal = ["#FFFFFF", "#FFC93D", "#FF5FB0", "#FF6A5C", "#5CF2D6", "#FFB4DA", "#FF9A3D", "#C8FF6A"].map((c) => new THREE.Color(c));
    const N = 1800;
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), base = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      let x = s * Math.cos(th), y = u, z = s * Math.sin(th);
      const fold = 1 + 0.09 * Math.sin(9 * th + 3 * y) * Math.cos(7 * y) + 0.05 * Math.sin(17 * th);
      const inner = Math.random() < 0.18 ? 0.55 + Math.random() * 0.4 : 1;
      x *= 2.05 * fold * inner; y *= 1.55 * fold * inner; z *= 1.7 * fold * inner;
      x += Math.sign(x || 1) * 0.16;
      base.set([x, y, z], i * 3);
      pos.set([x, y, z], i * 3);
      const c = pal[Math.floor((th / (Math.PI * 2)) * 6 + (y > 0 ? 1 : 3)) % pal.length].clone().lerp(new THREE.Color("#fff"), Math.random() * 0.25);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.2, map: tex, vertexColors: true, transparent: true, depthWrite: false }));
    root.add(pts);
    const shell = new THREE.LineSegments(
      new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(2.9, 1)),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07 })
    );
    root.add(shell);
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.3 }));
    core.scale.set(3.4, 3.4, 1);
    root.add(core);

    let nodes: Record<string, Node> = {};
    let pulses: { sp: THREE.Sprite; curve: THREE.QuadraticBezierCurve3; t: number; v: number }[] = [];
    let on = true, vy = 0, flash = 0, key = "";
    let drag: { x: number; y: number; m: number } | null = null;
    const ray = new THREE.Raycaster();

    function sync(ps: Project[], ts: Task[]) {
      const k = ps.map((p) => p.id + p.color).join();
      if (k !== key) {
        key = k;
        Object.values(nodes).forEach((n) => { root.remove(n.g); root.remove(n.line); });
        nodes = {};
        ps.forEach((p, i) => {
          const yy = 1 - ((i + 0.5) / ps.length) * 2, rr = Math.sqrt(1 - yy * yy), ph = i * 2.39996;
          const v = new THREE.Vector3(Math.cos(ph) * rr * 4, yy * 2.9, Math.sin(ph) * rr * 4);
          const c = new THREE.Color(p.color);
          const grp = new THREE.Group();
          grp.position.copy(v);
          const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
          halo.scale.set(1.6, 1.6, 1);
          const ball = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 24), new THREE.MeshBasicMaterial({ color: c.clone().lerp(new THREE.Color("#fff"), 0.35) }));
          grp.add(halo, ball);
          ball.userData.id = p.id; halo.userData.id = p.id;
          root.add(grp);
          const mid = v.clone().multiplyScalar(0.5).add(new THREE.Vector3(0, 0.8, 0));
          const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), mid, v);
          const line = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(curve.getPoints(40)),
            new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })
          );
          root.add(line);
          nodes[p.id] = { g: grp, halo, ball, line, curve, c, s: 0.6, target: 0.6, bump: 0 };
        });
      }
      for (const p of ps) {
        const n = nodes[p.id];
        if (n) n.target = 0.55 + Math.min(ts.filter((t) => !t.done && t.project_id === p.id).length, 8) * 0.07;
      }
    }

    function fire(id: string | null) {
      flash = 1;
      const n = id ? nodes[id] : undefined;
      if (!n) return;
      n.bump = 1;
      for (let i = 0; i < 4; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: n.c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        sp.scale.set(0.7, 0.7, 1);
        root.add(sp);
        pulses.push({ sp, curve: n.curve, t: 1 + i * 0.12, v: 0.018 + Math.random() * 0.006 });
      }
    }

    function size() {
      const r = cv.parentElement!.getBoundingClientRect();
      if (!r.width || !r.height) return;
      R.setSize(r.width, r.height, false);
      cam.aspect = r.width / r.height;
      cam.position.z = r.width < 520 ? 12.5 : 10.5;
      cam.updateProjectionMatrix();
    }
    const ro = new ResizeObserver(size);
    ro.observe(cv.parentElement!);
    size();

    const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, m: 0 }; cv.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.m += Math.abs(dx) + Math.abs(dy);
      vy = dx * 0.0036;
      root.rotation.y += dx * 0.008;
      root.rotation.x = Math.max(-0.7, Math.min(0.7, root.rotation.x + dy * 0.005));
      drag.x = e.clientX; drag.y = e.clientY;
    };
    const up = (e: PointerEvent) => {
      if (drag && drag.m < 8) {
        const r = cv.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam);
        const hit = ray.intersectObjects(Object.values(nodes).flatMap((n) => [n.ball, n.halo]))[0];
        if (hit) pickRef.current(hit.object.userData.id);
      }
      drag = null;
    };
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", up);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let tm = 0, raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!on || document.hidden) return;
      tm += 0.016;
      if (!drag) { root.rotation.y += reduce ? 0 : 0.0018 + vy; vy *= 0.94; }
      if (!reduce) {
        const a = geo.attributes.position.array as Float32Array;
        for (let i = 0; i < N; i += 3) {
          const w = 1 + 0.025 * Math.sin(tm * 2 + i * 0.01);
          a[i * 3] = base[i * 3] * w; a[i * 3 + 1] = base[i * 3 + 1] * w; a[i * 3 + 2] = base[i * 3 + 2] * w;
        }
        geo.attributes.position.needsUpdate = true;
      }
      flash *= 0.95;
      (core.material as THREE.SpriteMaterial).opacity = 0.22 + flash * 0.55 + 0.06 * Math.sin(tm * 1.6);
      core.scale.setScalar(3.4 + flash * 1.6);
      shell.rotation.y -= 0.001;
      for (const n of Object.values(nodes)) {
        n.s += (n.target - n.s) * 0.05;
        n.bump *= 0.93;
        const s = n.s * (1 + n.bump * 0.9) + 0.04 * Math.sin(tm * 2 + n.g.position.x);
        n.halo.scale.setScalar(s * 2.6);
        n.ball.scale.setScalar(0.7 + s * 0.6);
        (n.line.material as THREE.LineBasicMaterial).opacity = 0.35 + n.bump * 0.6;
      }
      pulses = pulses.filter((p) => {
        p.t -= p.v;
        if (p.t <= 0) { root.remove(p.sp); p.sp.material.dispose(); flash = Math.min(1, flash + 0.35); return false; }
        p.sp.position.copy(p.curve.getPoint(Math.min(1, p.t)));
        return true;
      });
      R.render(sc, cam);
    };
    loop();

    api.current = { sync, fire, setActive: (v) => { on = v; if (v) size(); } };
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointermove", move);
      cv.removeEventListener("pointerup", up);
      R.dispose();
      api.current = null;
    };
  }, []);

  useEffect(() => { api.current?.sync(projects, tasks); }, [projects, tasks]);
  useEffect(() => { api.current?.setActive(active); }, [active]);

  return <canvas ref={canvas} aria-label="3D mind: each glowing lobe is a project. Tap one to open it." />;
});
