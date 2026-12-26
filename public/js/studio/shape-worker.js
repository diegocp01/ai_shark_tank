import { portraits } from './cast-landmarks.js';
import { cranium } from './cast-shape.js';

self.onmessage = ({data:{name,study,fit}}) => {
  // Look the panel member up locally to keep each sculpt's identity tests
  // intact. Only the custom founder needs measurements from the caller.
  const shape = cranium(study || portraits[name],fit);
  const arrays = Object.values(shape).filter(ArrayBuffer.isView);
  self.postMessage(shape, [...arrays,...shape.deltas].map(a => a.buffer));
};
