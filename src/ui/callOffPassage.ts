import { endPassage, passageOf } from '../state/passage.ts';
import { leaveScene, useScene } from '../state/scene.ts';
import { dropPassageWords } from './passageWords.ts';
import { shelveScene } from './sceneHost.ts';

/**
 * The page come to in a passage cannot show its scene (its model's files did not come): the
 * passage ends at once, and the picture held for it goes, so what the page says is in sight.
 */
export function callOffPassage(): void {
  if (passageOf()) endPassage();
  dropPassageWords();
  const { request } = useScene.getState();
  if (request?.passing) {
    leaveScene(request.visit);
    shelveScene();
  }
}
