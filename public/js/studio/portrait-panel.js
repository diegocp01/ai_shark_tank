// Five camera crops from the running scene. A phone in portrait would
// otherwise lose the outside seats or reduce the panel to a narrow strip.
// Use the existing context and one shadow update for the whole frame.
import * as THREE from "three";

export function createPortraitPanel(renderer, scene) {
  const portrait = new THREE.PerspectiveCamera(16, 1, .05, 35);
  const target = new THREE.Vector3();
  const size = new THREE.Vector2();
  const twoRows = [
    [0,0,1/3,.467],[1/3,0,2/3,.467],[2/3,0,1,.467],
    [0,.467,.5,1],[.5,.467,1,1],
  ];
  const threeRows = [
    [0,0,.5,.262],[.5,0,1,.262],
    [0,.262,1,.516],
    [0,.516,.5,1],[.5,.516,1,1],
  ];
  return (actors,seats,progress) => {
    renderer.getSize(size);
    const layout = size.y>=716 && size.x/size.y < .70 ? threeRows : twoRows;
    const compact = layout===twoRows && size.y<716;
    const auto = renderer.shadowMap.autoUpdate;
    const distance = 1.93-.058*progress;
    renderer.setScissorTest(true);
    const visible = actors.map(a=>a.root.visible);
    try {
      for (let i=0;i<actors.length;i++) {
        const [l,top,r,base] = layout[i];
        // A short handset needs space below the row of faces for both
        // captions and the expanded transport, even while paused.
        const t = compact && top>0 ? .34 : top;
        const b = compact && base<1 ? .34 : base;
        const x = Math.round(l*size.x), y = Math.round((1-b)*size.y);
        const w = Math.round(r*size.x)-x, h = Math.round((1-t)*size.y)-y;
        renderer.setScissor(x,y,w,h);
        renderer.setViewport(x,y,w,h);
        // Aim from just inside each seat's sightline toward the founder.
        const actor = actors[i];
        const {position,yaw} = seats[i];
        actor.headPosition(target);
        const pan = (2-i)*.071;
        portrait.position.set(position.x+distance*Math.sin(yaw+pan),target.y+.01,
          position.z+distance*Math.cos(yaw+pan));
        portrait.aspect = w/h;
        const bottom = b===1 && layout===threeRows;
        const height = Math.max(.31/portrait.aspect,bottom?.79:b===1?compact?.924:.608:.452);
        target.y -= height*(bottom?.294:b===1?compact?.32:.229:.119);
        portrait.fov = THREE.MathUtils.radToDeg(2*Math.atan(height/(2*distance)));
        portrait.lookAt(target);
        portrait.updateProjectionMatrix();
        if (i>0 || !renderer.shadowMap.enabled) {
          actors.forEach((other,n)=>other.root.visible=n===i);
        }
        renderer.render(scene,portrait);
        renderer.shadowMap.autoUpdate=false;
      }
    } finally {
      actors.forEach((actor,i)=>actor.root.visible=visible[i]);
      renderer.shadowMap.autoUpdate=auto;
      renderer.setScissorTest(false);
      renderer.setViewport(0,0,size.x,size.y);
    }
  };
}
