// Measurements of the supplied 1488 x 510 neutral lineup, in atlas pixels.
// The x origin is the facial midline. Positive Z points toward the camera.
// Each transverse section describes [height, left, right, front, side, back].
// Eyes: iris x/y, outer and inner half-widths, upper/lower lid heights, iris radius.
// Ear: transverse position, height, vertical radius, relief and optional
// fore/aft centre. The centre sits farther back on a longer cranium.
// Lips: X of centre, left/right extent, seam Y at nine stations, lip thickness,
// jaw travel, and two independent corner lifts. Nose: tip Y, wing width, projection.
// Nasal base: rotation of the tip, septum depth, flare along the rim.
// Speech: upper lip contribution, aperture falloff, left/right bias, lateral
// jaw excursion, corner elevation, pursing, and the incisal edges at rest.
// Lift corrections use the nine lip stations during an open vowel. The
// dental fit gives incisor widths, canine width, midline and arch curvature.
// The frontal guide does not measure depth. These profile fits describe
// radix depth, dorsal convexity, tip radius, alar fullness and septal drift.
// Planes are brow relief, cheek relief, buccal hollow, jaw fullness and
// upper/lower lip projection. All distances use the same atlas units.
// The bare scalp also exposes the height of the occipital turn above
// the eyes, the depth of the nape and the relief above the nuchal line.
// A lip profile fits the dental arch projection, lower lip setback,
// tissue below it and its backward travel when the jaw opens.
export const portraits = {
  barbara: {
    center: 172, span: [13, 307], mm: .51, eyeLine: 231, chin: 441, neck: 89,
    eyes: [[-55.5,231,25,25,7,8,10.6],[57,230,25,25,7.4,8.3,10.8]],
    iris: 0x727579, nose: [305, 35, 44], chinPad: 14, ear: [134, 274, 53, 17],
    profile: [7.1, 2.1, 15.4, 12, -1.25], nasalBase:[-.36,9.2,1.2], planes: [5.7, 12.2, 3.6, 1.9, 6.8, 9.1],
    lips: [0,52,53,[358,360,361,361,363,362,361,360,358],10,18,28,10,14],
    lipProfile:[6.3,3.2,1.1,3.4],
    speech: {lift:.24,falloff:.76,bias:.15,slide:1.5,corners:3.7,purse:.216,upper:5.6,lower:4.7},
    lipLift:[0,-.6,.58,.86,.33,1.44,.63,-.75,0], dental:[15.2,12.6,12.2,-.83,.065],
    sections: [
      [-5,0,0,-22,-22,-22],[1,45,44,55,-15,-79],[13,81,76,87,-8,-109],
      [37,112,110,135,0,-145],[74,140,132,164,0,-170],[123,153,141,177,2,-183],
      [161,153,142,161,4,-184],[204,144,138,153,5,-175],[230,132,130,143,4,-158],
      [257,124,122,149,6,-132],[289,119,117,148,10,-101],[328,113,110,146,21,-72],
      [357,102,102,148,35,-52],[386,89,90,142,54,-15],[407,71,70,145,77,29],
      [423,49,50,143,96,63],[437,22,24,132,111,90],[442,0,0,114,114,114],
    ],
  },
  kevin: {
    center: 458, span: [312,598], mm: .538, eyeLine: 211, chin: 430, neck: 105,
    occipital: { turn:29, base:134, crest:3.5 },
    eyes: [[-61.5,211,28,24,5.5,7.6,11.1],[56.5,211,27,24,5.5,7.3,10.9]],
    iris: 0x55372a, nose: [274,40,48], chinPad: 14, ear: [134,256,53,15],
    profile: [8.2, 3.9, 18.9, 15.1, 1.3], nasalBase:[2.3,11,2.2], planes: [9.5, 8.7, .72, 6.3, 5.2, 6.4],
    lips: [-1,54,56,[339,337,337,337,339,337,337,338,341],8,15,23.4,8,6],
    lipProfile:[5.2,4.3,3.6,4.1],
    speech: {lift:.111,falloff:.55,bias:-.29,slide:-2.7,corners:-1.6,purse:.186,upper:3.6,lower:1.1},
    lipLift:[0,.32,-.6,-.24,2.17,.26,-.21,.54,0], dental:[16.9,13.3,11.5,-1.33,.027],
    sections: [
      [19.4,0,0,-20,-20,-20],[21,20,20,5,-15,-44],[29,49,47,42,-14,-80],
      [49,83,81,85,-10,-120],[83,115,113,123,-6,-161],[122,134,131,149,-1,-183],
      [166,143,140,161,1,-192],[196,141,138,159,3,-191],[211,139,136,151,4,-188],
      [237,136,134,158,6,-170],[269,134,131,158,10,-145],[307,127,126,156,15,-100],
      [343,116,117,156,28,-59],[373,102,101,149,39,-20],[397,80,77,150,63,20],
      [417,50,49,149,83,54],[427,20,19,133,107,89],[431,0,0,114,114,114],
    ],
  },
  daymond: {
    center: 746, span: [605,882], mm: .531, eyeLine: 208, chin: 458, neck: 109,
    occipital: { turn:39, base:142, crest:1.25 },
    eyes: [[-60.5,208.5,28,26,8.4,8.6,11.7],[59.5,207,28,25,8.4,9.1,11.6]],
    iris: 0x4c3023, nose: [269,43,41.2], chinPad: 20.1, ear: [132,251,51,11],
    profile: [6, -1.2, 21.9, 16.3, -.7], nasalBase:[.09,8.75,4.7], planes: [6.2, 11.2, 1.1, 7.5, 9.9, 11.4],
    lips: [1,56,55,[344,343,343,344,345,343,342,342,341],16,22,34.1,16,13],
    lipProfile:[4.4,2.48,8.7,5.6],
    speech: {lift:.17,falloff:1.26,bias:.08,slide:.6,corners:.7,purse:.331,upper:4.9,lower:3.8},
    lipLift:[0,.26,-.42,1.1,.91,.28,-.43,-.56,0], dental:[17.4,14.8,11.4,1.05,.041],
    sections: [
      [15.5,0,0,-15,-15,-15],[18,26,25,13,-12,-42],[28,57,54,48,-11,-84],
      [52,94,89,93,-9,-126],[72,113,108,117,-7,-147],[94,128,122,140,-5,-162],
      [110,134,129,148,-4,-169],[132,139,135,157,-2,-175],[158,141,137,161,-1,-178],
      [181,140,136,160,0,-179],[208,137,134,154,2,-177],[243,136,135,159,4,-165],
      [276,135,133,160,7,-150],[310,131,129,162,11,-103],[343,121,122,163,20,-61],
      [377,110,107,155,32,-20],[400,94,92,150,51,12],[424,66,67,153,74,47],
      [443,45,46,151,100,73],[454,24,25,138,111,94],[458,0,0,114,114,114],
    ],
  },
  lori: {
    center: 1037, span: [889,1174], mm: .526, eyeLine: 214, chin: 436, neck: 85,
    eyes: [[-54.5,213.5,27,26,9.3,9.6,11.8],[53.5,213,27,25,9.3,9.3,11.7]],
    iris: 0x674431, nose: [279,31,44], chinPad: 13, ear: [118,267,52,12],
    profile: [6.5, -.7, 15.6, 11.3, .6], nasalBase:[-1.9,8.45,.8], planes: [4.7, 13.1, 1.9, 1.7, 7.1, 7.3],
    lips: [-1,48,50,[350,349,348,348,350,349,349,348,347],10,16,29,13,11],
    lipProfile:[7.4,1.63,1.9,3.6],
    speech: {lift:.274,falloff:.93,bias:-.12,slide:-.8,corners:2.8,purse:.274,upper:6.2,lower:5.5},
    lipLift:[0,-.33,.16,.15,1.22,.18,.88,.4,0], dental:[16.2,13.2,11.8,.47,.073],
    sections: [
      [-8,0,0,-19,-19,-19],[-2,50,50,44,-12,-98],[15,91,90,104,-9,-136],
      [44,122,121,143,-6,-174],[82,142,137,158,-1,-182],[121,142,137,160,2,-185],
      [168,134,130,157,5,-180],[214,125,121,147,6,-169],[246,122,119,151,7,-151],
      [280,118,116,152,12,-125],[316,110,108,151,22,-84],[350,101,99,150,33,-50],
      [378,89,86,144,43,-10],[401,70,68,144,62,26],[419,47,47,145,83,57],
      [433,21,21,133,106,85],[437,0,0,114,114,114],
    ],
  },
  mark: {
    center: 1329, span: [1179,1469], mm: .546, eyeLine: 212, chin: 433, neck: 108,
    occipital: { turn:35, base:144, crest:3, drop:20 },
    eyes: [[-57.5,212,28,26,7.2,8.4,11.3],[52,211,26,25,7.4,8.6,11.2]],
    iris: 0x77513c, nose: [271,34,47], chinPad: 14, ear: [133,253,60,16.3,-24],
    profile: [11.4, 5.1, 18.8, 16.3, -1.7], nasalBase:[3.5,11.3,3.1], planes: [11.1, 10.7, 2.96, 5.8, 5.85, 6.1],
    lips: [1,49,50,[339,339,337,335,336,335,335,336,335],9,11,31,8,13],
    lipProfile:[6.22,3.25,3.35,4.08],
    speech: {lift:.14,falloff:.65,bias:.326,slide:3.2,corners:.3,purse:.239,upper:4.4,lower:1.5},
    lipLift:[0,-1.66,-1.04,-.76,1.25,1.54,1.84,.81,0], dental:[17.1,12.4,12.6,1.42,.056],
    sections: [
      [0,0,0,-29,-29,-29],[6,38,35,32,-27,-77],[23,78,73,86,-19,-123],
      [51,113,105,126,-9,-159],[89,134,128,152,-7,-185],[134,144,141,164,-4,-199],
      [180,145,143,161,0,-201],[211,135,132,150,2,-192],[241,127,126,154,2,-177],
      [268,126,124,155,5,-153],[309,122,119,152,15,-98],[337,117,114,153,23,-63],
      [368,110,108,149,32,-33],[394,95,93,152,54,8],[416,67,66,152,77,51],
      [429,33,33,140,98,74],[434,0,0,114,114,114],
    ],
  },
};

// The two fictional founder studies use a separate square atlas. Its higher
// density is normalised to the same units as the panel for articulation.
const studies = {
  broad: {
    center:144.7, span:[2,277], mm:.552, eyeLine:226, chin:446, neck:98,
    occipital:{turn:47, base:151, crest:4, drop:25},
    eyes:[[-56,226,24.5,27,6,7,10.8],[55,225.8,24,27,6.2,7,10.8]],
    iris:0x61412a, nose:[295,37,48.5], chinPad:15, ear:[128,268,57,16,-14],
    profile:[10.3, 2.7, 18.1, 15.9, 1.1], planes:[10, 11.3, 2.3, 5.6, 7.6, 8.8],
    lips:[2,49,48,[354,354,353,352,354,353,353,354,353],14,19,34,12,15],
    speech:{lift:.17,falloff:.84,bias:-.13,slide:-1,corners:1.4,purse:.293,upper:5,lower:3.4},
    sections:[
      [7,0,0,-38,-38,-38],[13,40,42,21,-32,-89],[30,75,77,74,-24,-133],
      [55,104,103,112,-18,-169],[85,126,121,140,-13,-193],[122,137,132,155,-8,-206],
      [159,139,131,161,-4,-210],[193,133,126,162,-1,-205],[225,126,122,152,1,-196],
      [252,123,120,155,5,-178],[279,119,117,156,11,-144],[314,117,114,157,21,-79],
      [349,114,111,156,31,-42],[374,106,105,148,39,-7],[402,86,84,152,58,29],
      [424,58,55,150,78,55],[440,31,29,138,102,83],[447,0,0,116,116,116],
    ],
  },
  oval: {
    center:426.4,span:[281,554],mm:.535,eyeLine:234,chin:444,neck:87,
    eyes:[[-58.4,234.1,26,28,8,8.6,11.2],[55,234.1,26,26,8.2,8.8,11.4]],
    iris:0x563822,nose:[298,33,45],chinPad:13,ear:[126,270,54,14],
    profile:[6.4, -.7, 14.6, 12.3, -.5], planes:[5.7, 12, 2.7, 2.2, 9.8, 10.2],
    lips:[1,50,51,[360,361,361,360,361,360,360,361,359],15,21,31,12,11],
    speech:{lift:.21,falloff:1.08,bias:.18,slide:1.6,corners:2.2,purse:.322,upper:5.3,lower:3.7},
    sections:[
      [-5,0,0,-22,-22,-22],[2,48,48,62,-12,-87],[17,83,85,91,-7,-124],
      [45,113,115,125,-3,-158],[84,137,131,156,1,-178],[134,142,130,158,2,-186],
      [174,135,129,161,2,-180],[211,128,124,155,6,-171],[233,125,120,148,6,-163],
      [260,122,119,153,10,-137],[289,118,115,155,14,-108],[320,115,112,151,20,-77],
      [355,109,107,149,29,-48],[381,98,96,145,45,-11],[405,77,75,147,65,24],
      [425,53,51,145,88,57],[438,27,27,136,103,84],[444,0,0,118,118,118],
    ],
  },
};

// Replays and camera cuts share a single fit, keyed to the presenter, not
// the performance seed. Keep the atlas landmarks for inverse UV mapping.
export function founderStudy(look,seed=1) {
  const source=studies[look.faceShape] || studies.broad;
  const jaw=Math.sin(seed*.683), temple=Math.cos(seed*.42), chin=Math.sin(seed*1.47);
  const cheek=Math.sin(seed*.935), volume=Math.sin(seed*1.72);
  const breadth=Math.sin(seed*1.192), spacing=Math.sin(seed*.084);
  const lid=Math.sin(seed*.027), slant=Math.sin(seed*2.418);
  const bow=Math.cos(seed*.221), tilt=Math.cos(seed*1.53);
  const sections=source.sections.map(([h,l,r,f,s,b])=>{
    const w=1+.103*jaw*Math.exp(-(((h-376)/60)**2))+.05*temple*Math.exp(-(((h-207)/95)**2))
      +.042*cheek*Math.exp(-(((h-276)/42)**2));
    // The studio atlas includes the volume of the swept fringe. Clipping
    // it leaves a lower crown and exposes the rounding of the temples.
    const clipped=look.hairStyle==='buzz' ? Math.max(0,(143-h)/160) : 0;
    const side=w-.074*clipped;
    return [h+19*clipped,l*side,r*side,f*(1-.091*clipped),s,b*(1-.048*clipped)];
  });
  const eyes=source.eyes.map(([cx,cy,outer,inner,up,down,iris])=>{
    const sign=Math.sign(cx);
    return [cx+3.73*spacing*sign,cy+sign*slant*.47,outer+1.67*temple,inner+1.58*temple,
      up*(1+.177*lid),down*(1+.094*lid),iris+.53*cheek];
  });
  const lips=[...source.lips];
  lips[0]+=1.4*tilt;
  lips[1]*=1+.112*breadth-.016*tilt;
  lips[2]*=1+.112*breadth+.016*tilt;
  lips[3]=lips[3].map((y,i)=>{
    const u=(i-4)*.25;
    return y+3.16*bow*u*u+1.43*tilt*u+3.64*slant+1.13*chin*Math.cos(u*6.1);
  });
  lips[4]*=1+.227*volume;
  lips[5]*=1+.166*volume-.054*bow;
  lips[6]+=4*chin;
  lips[7]+=3*temple;
  lips[8]-=2.7*jaw;
  const [brow,malar,hollow,jowl,upper,lower]=source.planes;
  const [height,width,reach]=source.nose;
  const [root,bridge,radius,flare]=source.profile;
  return {...source, guide:source, sections, eyes, eyeTilt:.34+1.54*slant, lips,
    planes:[brow+2.1*cheek,malar+2.7*cheek,hollow+1.8*tilt,jowl+1.4*jaw,upper+2.5*volume,lower+2.8*volume],
    speech:{...source.speech,slide:2.1*tilt, bias:.24*bow, lift:source.speech.lift+.066*volume},
    dental:[16.3+breadth,13.1+.94*breadth,11.77+.73*breadth,1.14*tilt,.05+.023*bow],
    chinPad:source.chinPad+3.7*chin, study:true,
    nose:[height+3.14*lid-(source===studies.broad?5.5:0),width+3.8*temple,reach+6.6*jaw],
    profile:[root+1.74*tilt,bridge+1.7*chin,radius+1.54*volume,flare+1.78*temple,1.14*slant],
    nasalBase:[1.95*chin,9.25+1.41*jaw,2.35+.98*cheek],
    style:look.hairStyle,beard:look.beard,lashes:look.lashes,neck:source.neck*(1+.055*jaw)};
}
