/* ============================================================
   FlameLab · 3D 分子构建器
   对照提示词 4.2 第二展厅：3D分子模拟
   根据 atoms.json 数据创建：
   - PBR 原子球（MeshPhysicalMaterial，metalness/roughness/clearcoat）
   - 化学键（CylinderGeometry，单/双/三键）
   - 电子云（半透明大球 + 噪波）
   - 分子组（多原子 + 键组合）
   ============================================================ */

import * as THREE from 'three';

let atomsData = null;
let bondsData = null;
let moleculesData = null;
let reactionsData = null;
let fullData = null;       // 缓存完整 JSON

/* 加载 atoms.json（仅一次，带重试） */
export async function loadAtomsData(retries = 2) {
  if (fullData) return fullData;
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch('/src/assets/data/atoms.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      atomsData = data.atoms;
      bondsData = data.bonds;
      moleculesData = data.molecules;
      reactionsData = data.reactions;
      fullData = data;
      return data;
    } catch (e) {
      lastErr = e;
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 500 * (attempt + 1)));
      }
    }
  }
  throw new Error(`无法加载原子数据（已重试${retries}次）: ${lastErr?.message}`);
}

export function getAtomConfig(symbol) {
  return atomsData?.[symbol] || atomsData?.['C'];
}
export function getMoleculeConfig(key) {
  return moleculesData?.[key];
}

/* ---------- 创建单个原子球 ----------
   PBR 材质：metalness/roughness/clearcoat，反应激活时 emissive 发光
*/
const atomMeshCache = {};
export function createAtom(symbol, opts = {}) {
  const cfg = getAtomConfig(symbol);
  const radius = (cfg?.radius || 0.35) * (opts.scale || 1);

  const geometry = new THREE.SphereGeometry(radius, 64, 64);
  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(cfg?.color || '#888888'),
    metalness: cfg?.metalness ?? 0.3,
    roughness: cfg?.roughness ?? 0.2,
    clearcoat: cfg?.clearcoat ?? 0.6,
    clearcoatRoughness: 0.1,
    emissive: new THREE.Color('#e8953a'),
    emissiveIntensity: 0,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData = {
    type: 'atom',
    symbol,
    name: cfg?.name || symbol,
    atomicNumber: cfg?.atomicNumber,
    atomicMass: cfg?.atomicMass,
    baseRadius: radius,
  };
  return mesh;
}

/* ---------- 创建化学键 ----------
   type: single(1根) / double(2根平行) / triple(3根)
*/
export function createBond(atomA, atomB, bondType = 'single', color = '#aab0c0') {
  const group = new THREE.Group();
  group.userData = { type: 'bond', bondType, atomA, atomB };

  const start = atomA.position.clone();
  const end = atomB.position.clone();
  const dir = new THREE.Vector3().subVectors(end, start);
  const length = dir.length();
  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);

  // 键的粗细
  const bondRadius = 0.05;
  const geometry = new THREE.CylinderGeometry(bondRadius, bondRadius, length, 16);
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),           // 默认亮银色，可由调用方覆盖
    metalness: 0.5,
    roughness: 0.3,
    emissive: new THREE.Color('#5b7ff5'),    // 明亮蓝发光轮廓
    emissiveIntensity: 0.2,
  });

  const bondCount = bondType === 'triple' ? 3 : bondType === 'double' ? 2 : 1;
  const offset = 0.12;

  for (let i = 0; i < bondCount; i++) {
    const bond = new THREE.Mesh(geometry, material);
    bond.position.copy(mid);

    // 计算朝向：圆柱默认沿Y轴，需旋转到 dir 方向
    const axis = new THREE.Vector3(0, 1, 0);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(axis, dir.clone().normalize());
    bond.quaternion.copy(quaternion);

    // 多键时垂直偏移
    if (bondCount > 1) {
      // 找一个垂直于 dir 的方向
      const perp = new THREE.Vector3(0, 0, 1);
      if (Math.abs(dir.clone().normalize().dot(perp)) > 0.99) perp.set(1, 0, 0);
      perp.crossVectors(dir, perp).normalize();
      const off = (i - (bondCount - 1) / 2) * offset;
      bond.position.add(perp.multiplyScalar(off));
    }

    group.add(bond);
  }

  return group;
}

/* ---------- 创建电子云 ----------
   半透明大球，opacity 0.06，depthWrite false
*/
export function createElectronCloud(atom, color) {
  const radius = atom.userData.baseRadius * 2.2;
  const geometry = new THREE.SphereGeometry(radius, 32, 32);
  const material = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color || atom.material.color),
    transparent: true,
    opacity: 0.06,
    depthWrite: false,
  });
  const cloud = new THREE.Mesh(geometry, material);
  cloud.position.copy(atom.position);
  cloud.userData = { type: 'electronCloud' };
  return cloud;
}

/* ---------- 构建完整分子 ----------
   根据 molecule key 组装原子 + 键
   返回 { group, atoms: [], bonds: [], info }
*/
export function buildMolecule(key) {
  const group = new THREE.Group();
  const atoms = [];
  const bonds = [];
  const cfg = getMoleculeConfig(key);

  if (!cfg) return { group, atoms, bonds, info: null };

  if (key === 'CO2') {
    // O=C=O 直线型
    const c = createAtom('C'); c.position.set(0, 0, 0); atoms.push(c); group.add(c);
    const o1 = createAtom('O'); o1.position.set(1.16, 0, 0); atoms.push(o1); group.add(o1);
    const o2 = createAtom('O'); o2.position.set(-1.16, 0, 0); atoms.push(o2); group.add(o2);
    bonds.push(createBond(c, o1, 'double')); group.add(bonds[bonds.length-1]);
    bonds.push(createBond(c, o2, 'double')); group.add(bonds[bonds.length-1]);
  } else if (key === 'O2') {
    const o1 = createAtom('O'); o1.position.set(0.6, 0, 0); atoms.push(o1); group.add(o1);
    const o2 = createAtom('O'); o2.position.set(-0.6, 0, 0); atoms.push(o2); group.add(o2);
    bonds.push(createBond(o1, o2, 'double')); group.add(bonds[bonds.length-1]);
  } else if (key === 'CO') {
    const c = createAtom('C'); c.position.set(0.6, 0, 0); atoms.push(c); group.add(c);
    const o = createAtom('O'); o.position.set(-0.6, 0, 0); atoms.push(o); group.add(o);
    bonds.push(createBond(c, o, 'triple')); group.add(bonds[bonds.length-1]);
  } else if (key === 'H2O') {
    // 弯曲型，键角 104.5°
    const o = createAtom('O'); o.position.set(0, 0, 0); atoms.push(o); group.add(o);
    const angle = 104.5 * Math.PI / 180;
    const h1 = createAtom('H'); h1.position.set(Math.cos(angle/2)*0.96, Math.sin(angle/2)*0.96, 0); atoms.push(h1); group.add(h1);
    const h2 = createAtom('H'); h2.position.set(-Math.cos(angle/2)*0.96, Math.sin(angle/2)*0.96, 0); atoms.push(h2); group.add(h2);
    bonds.push(createBond(o, h1, 'single')); group.add(bonds[bonds.length-1]);
    bonds.push(createBond(o, h2, 'single')); group.add(bonds[bonds.length-1]);
  } else if (key === 'C') {
    const c = createAtom('C'); c.position.set(0, 0, 0); atoms.push(c); group.add(c);
  }

  return { group, atoms, bonds, info: cfg };
}

/* ---------- 反应动画用：自由原子（用于燃烧动画） ---------- */
export function buildReactionActants(reaction) {
  if (reaction === 'complete_combustion') {
    // C + O2
    const c = createAtom('C'); c.position.set(-2.5, 0, 0);
    const o1 = createAtom('O'); o1.position.set(2, 0.6, 0);
    const o2 = createAtom('O'); o2.position.set(2.9, -0.3, 0);
    const o2bond = createBond(o1, o2, 'double');
    return { reactants: [{ atom: c, label: 'C' }, { group: makeGroup([o1, o2], [o2bond]), atoms: [o1, o2], bond: o2bond, label: 'O₂' }] };
  } else if (reaction === 'incomplete_combustion') {
    // 2C + O2
    const c1 = createAtom('C'); c1.position.set(-3, 0.5, 0);
    const c2 = createAtom('C'); c2.position.set(-2, -0.6, 0);
    const o1 = createAtom('O'); o1.position.set(2.5, 0.6, 0);
    const o2 = createAtom('O'); o2.position.set(3.4, -0.3, 0);
    const o2bond = createBond(o1, o2, 'double');
    return { reactants: [
      { atom: c1, label: 'C' }, { atom: c2, label: 'C' },
      { group: makeGroup([o1, o2], [o2bond]), atoms: [o1, o2], bond: o2bond, label: 'O₂' },
    ]};
  }
  return { reactants: [] };
}

function makeGroup(meshes, bonds) {
  const g = new THREE.Group();
  meshes.forEach(m => g.add(m));
  bonds.forEach(b => g.add(b));
  return g;
}

/* ---------- 通用：设置原子发光强度（反应激活） ---------- */
export function setAtomEmissive(atom, intensity) {
  if (atom && atom.material) {
    atom.material.emissiveIntensity = intensity;
  }
}

/* ---------- 通用：键的淡入淡出 ---------- */
export function setBondOpacity(bondGroup, opacity) {
  bondGroup?.traverse(child => {
    if (child.isMesh && child.material) {
      child.material.transparent = true;
      child.material.opacity = opacity;
    }
  });
}
