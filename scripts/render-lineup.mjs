// Regenerate the lightweight lobby artwork from the same rig as the show.
// Run with node --import ./tests/offline.mjs scripts/render-lineup.mjs
// Playwright serves the entire scene from disk. No studio or providers needed.
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { SHARK_PROFILES } from '../src/lib/sharkProfiles.js';

const browser = await chromium.launch({
  channel:process.env.PLAYWRIGHT_CHANNEL || undefined,
  args:['--disable-background-networking',...(process.platform==='darwin'?['--use-angle=metal']:[])],
});
try {
  const page = await browser.newPage({serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{ if(message.type()==='error')errors.push(message.text()); });
  await page.route('**/*',route=>{
    const {hostname,pathname} = new URL(route.request().url());
    if(hostname!=='localhost') return route.abort();
    if(pathname==='/favicon.ico') return route.fulfill({status:204});
    if(pathname==='/') return route.fulfill({
      contentType:'text/html',
      body:'<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>',
    });
    if(pathname.startsWith('/vendor/three/')) return route.fulfill({path:pathname.replace('/vendor/','node_modules/')});
    if(pathname==='/js/icons.js'||/^\/(js\/studio|models\/cast)\//.test(pathname)) return route.fulfill({path:'public'+pathname});
    console.warn('Missing local asset', pathname);
    return route.abort();
  });
  await page.goto('http://localhost/');
  const result = await page.evaluate(async ({cast,width})=>{
    const T = await import('three');
    const {createCharacter} = await import('/js/studio/character.js');
    const stage = new T.Scene();
    const render = new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
    render.setSize(width,width*.72);
    render.toneMapping=T.NeutralToneMapping;
    render.toneMappingExposure=.97;
    stage.add(new T.HemisphereLight('#dbe9fd','#493b42',.58));
    for(const [colour,intensity,x,y,z] of [
      ['#ffecd8',2.8,-3,4,4], ['#8bbfff',.81,4,2,3],
      ['#9ccaff',4.25,2,2,-1.7], ['#ffc680',3.35,-1,1,-2],
    ]){
      const lamp=new T.DirectionalLight(colour,intensity);
      lamp.position.set(x,y,z);
      stage.add(lamp);
    }
    // Block from the eye line, with the presenters on three depth planes.
    const layout = [
      ['vera',-.369,.299,0,1,.66,.03],
      ['max',-.184,.145,-.385,.979,.35,.028],
      ['rex',0,.269,.285,1.141,-.04,.002],
      ['wes',.183,.148,-.385,.961,-.47,-.025],
      ['luna',.366,.298,0,1.048,-.55,-.035],
    ];
    await Promise.all(layout.map(async ([id,x,top,z,scale,turn,yaw])=>{
      const person=cast.find(actor=>actor.id===id);
      const a=createCharacter({look:person.look,color:person.color,seed:cast.indexOf(person)+1,pose:id==='rex'?'sit':'stand'});
      stage.add(a.root);
      await a.ready;
      if(!a.root.getObjectByName('Sculpted head')) throw Error('Missing portrait '+id);
      a.root.scale.setScalar(scale);
      a.root.rotation.y=turn;
      a.update(.09,.25);
      const gaze=a.headPosition().add(new T.Vector3(Math.sin(yaw)*4,-.03,4));
      a.setLookTarget(gaze);
      for(let i=0;i<22;i++)a.update(.09,.25);
      const eyes=a.headPosition();
      a.root.position.set(x,.36-top,z).sub(eyes);
      a.setLookTarget(gaze.add(a.root.position));
      a.update(.09,.25);
      // A narrower key and a pair of coloured kickers for the cover shoot.
      const finished=new Set();
      a.root.traverse(node=>{
        const m=node.material;
        if(!m?.userData.portrait || finished.has(m)) return;
        finished.add(m);
        const prepare=m.onBeforeCompile;
        m.onBeforeCompile=shader=>{
          prepare(shader);
          shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
            float side = dot(n,normalize(vec3(-.62,.38,.76)));
            float blueEdge = pow(max(0.,n.x-.17),3.0) * smoothstep(-.28,.25,n.y);
            float goldEdge = pow(max(0.,-n.x-.35),2.0) * smoothstep(-.2,.05,n.y);
            outgoingLight *= vec3(.36,.44,.59)+smoothstep(-.28,.85,side)*vec3(.85,.735,.54);
            outgoingLight += vec3(.125,.275,.43)*blueEdge+vec3(.65,.312,.13)*goldEdge;
            #include <opaque_fragment>`);
        };
      });
    }));
    const camera=new T.OrthographicCamera(-.5,.5,.36,-.36,.1,8);
    camera.position.z=4;
    render.render(stage,camera);
    return render.domElement.toDataURL('image/webp',.947).split(',')[1];
  },{cast:SHARK_PROFILES,width:Number(process.env.ART_WIDTH)||2400});
  if(errors.length) throw new Error('Portrait render failed\n'+errors.join('\n'));
  await writeFile(process.argv[2] || 'public/lineup.webp',Buffer.from(result,'base64'));
} finally {
  await browser.close();
}
