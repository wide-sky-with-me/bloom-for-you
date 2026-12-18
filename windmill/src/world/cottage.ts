import * as THREE from 'three';

export function createCottage(model: THREE.Group) {
  const surfaces = new Map<string, THREE.MeshStandardMaterial>();
  model.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = child.receiveShadow = true;
    const material = child.material;
    if (material instanceof THREE.MeshStandardMaterial) surfaces.set(material.name, material);
  });
  const glass = surfaces.get('Starlight');
  const lamps = surfaces.get('Honey');
  if (!glass || !lamps) throw new Error('Missing cottage windows or porch lights');

  glass.emissive.set('#ffad64');
  lamps.emissive.set('#ffc471');
  // A single pool of light ties the lanterns to the timber and the steps.
  const porch = new THREE.PointLight('#ffbf82', 0, 4.6);
  porch.position.set(0, 2.16, 4.06);
  model.add(porch);

  const update = (night: number) => {
    glass.emissiveIntensity = .025 + .69 * night;
    lamps.emissiveIntensity = .14 + 2.65 * night;
    porch.intensity = 3.8 * night;
  };
  update(0);
  return { facade: model, update };
}
