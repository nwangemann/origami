import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { BufferGeometry, Mesh, MeshStandardMaterial } from 'three';
import type { Model } from '../../engine/types.ts';
import type { CardPlace } from '../../models/site.ts';
import { tickCard } from '../../state/card.ts';
import { makeCardGeometry, makeCardMaterial } from './sampleCard.ts';

/** Longest a frame may carry the card on, ms: a page that was held up does not skip its fade. */
const MAX_DT_MS = 100;

interface CardParts {
  geometry: BufferGeometry;
  material: MeshStandardMaterial;
}

/** Drawn once a page, when a card is first seen, and kept: the page that follows shows it going. */
const kept = new Map<string, CardParts>();

function partsOf(id: string, place: CardPlace): CardParts {
  let parts = kept.get(id);
  if (!parts) {
    parts = { geometry: makeCardGeometry(place), material: makeCardMaterial(place) };
    kept.set(id, parts);
  }
  return parts;
}

function draw(mesh: Mesh, id: string, place: CardPlace, shown: number): void {
  mesh.visible = shown > 0;
  if (shown === 0) return;
  const { geometry, material } = partsOf(id, place);
  mesh.geometry = geometry;
  mesh.material = material;
  material.opacity = shown;
}

/**
 * The card in the finished model's pockets, between the layers that hold it. It is drawn in the
 * paper's own group, so it goes wherever the paper goes.
 */
export function SampleCard(props: { model: Model; place: CardPlace; playhead: () => number }) {
  const { model, place, playhead } = props;
  const mesh = useRef<Mesh>(null);
  const ends = model.steps.length;
  useFrame((_, dt) => {
    if (!mesh.current) return;
    const away = Math.abs(ends - playhead());
    draw(mesh.current, model.id, place, tickCard(model.id, away, Math.min(dt * 1000, MAX_DT_MS)));
  });
  return <mesh ref={mesh} dispose={null} visible={false} castShadow receiveShadow />;
}
