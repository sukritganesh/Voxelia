import { BLOCK } from './terrain.js';

// A 16×16 face grid gives cut stone, wood grain, and manufactured seams a
// consistent scale with existing blocks. Lighting is applied by the caller.
export const materialPatterns = `
  if (id == ${BLOCK.ASPHALT} || id == ${BLOCK.WHITE_PAINT} || id == ${BLOCK.YELLOW_PAINT}) {
    if (f != 2) color = baseColor(${BLOCK.ASPHALT});
    pattern *= .55;
    if (grain > .93) color *= 1.09;
  } else if (id == ${BLOCK.CONCRETE}) {
    pattern *= .4;
    vec2 seam = mod(world.xz, 5.);
    if (f == 2 && min(seam.x,seam.y) < .045) color *= .76;
  } else if (id == ${BLOCK.METAL_SIDING} || id == ${BLOCK.GREEN_SIDING}) {
    float across = f == 0 || f == 1 ? world.z : world.x;
    float ribs = cos(6.283185 * fract(across) * 5.);
    color *= .92 + .13*ribs*(1.-smoothstep(12.,50.,length(offset)));
    pattern *= .14;
  } else if (id == ${BLOCK.TNT} || id == ${BLOCK.PRIMED_TNT}) {
    if (f == 2 || f == 3) {
      vec2 cap = mod(pix, 5.);
      color = cap.x < 1. || cap.y < 1. ? vec3(.32,.15,.12) : vec3(.69,.27,.20);
      if (distance(pix, vec2(7.5)) < 2.) color = vec3(.24,.22,.18);
    } else {
      if (mod(pix.x,5.) < 1.) color *= .65;
      if (pix.y >= 6. && pix.y <= 10.) {
        color = vec3(.93,.82,.56);
        if (mod(pix.x - pix.y + 16.,8.) < 2.) color *= .35;
      }
    }
    if (id == ${BLOCK.PRIMED_TNT}) color = mix(color, vec3(1.,.95,.75), .7*step(0.,sin(time*26.)));
  } else if (id == ${BLOCK.GRANITE}) {
    if (fleck > .78) color = mix(color, vec3(.86,.78,.72), .65);
    if (grain < .14) color *= .62;
  } else if (id == ${BLOCK.BASALT} || id == ${BLOCK.LIMESTONE}) {
    pattern += (fleck - .5) * .13;
    if (id == ${BLOCK.LIMESTONE} && pix.y == floor(3. + 2.*sin(pix.x*.3))) color *= .93;
  } else if (id == ${BLOCK.SANDSTONE} || id == ${BLOCK.SLATE}) {
    float drift = floor(sin(pix.x*.24 + block.x)*1.3);
    float band = mod(pix.y + drift, id == ${BLOCK.SLATE} ? 5. : 7.);
    if (band < 1.) color *= .82;
    if (band < 2. && band >= 1.) color *= 1.08;
  } else if (id == ${BLOCK.MARBLE}) {
    float vein = mod(pix.x*.6 + pix.y + 2.*sin(pix.x*.48) + 16., 12.);
    color = mix(color, vec3(.53,.57,.57), (1. - smoothstep(.3, 1.8, vein)) * .6);
    pattern *= .5;
  } else if (id == ${BLOCK.COBBLE} || id == ${BLOCK.STONE_BRICK}) {
    float rough = id == ${BLOCK.COBBLE} ? 1. : 0.;
    float y = pix.y + rough * floor(hash(vec2(floor(pix.x/3.), block.y))*2.);
    float row = floor(y/4.);
    float x = pix.x + mod(row,2.)*4.;
    float blockShade = hash(vec2(floor(x/8.), row) + block);
    if (mod(y,4.) < 1. || mod(x,8.) < 1.) color *= .68;
    else color *= .90 + .20 * blockShade;
  } else if (id == ${BLOCK.CLAPBOARD} || id == ${BLOCK.CREAM_SIDING}) {
    float lap = mod(pix.y, 4.);
    color *= lap < 1. ? .78 : lap < 2. ? 1.07 : 1.;
    pattern *= .4;
  } else if (id == ${BLOCK.ROOF_SHINGLES} || id == ${BLOCK.RED_ROOF}) {
    float row = floor(pix.y/4.);
    float col = pix.x + 4.*mod(row,2.);
    color *= mod(pix.y,4.) < 1. || mod(col,8.) < 1. ? .74 : 1.;
    color *= .94 + .13*hash(vec2(floor(col/8.),row) + block);
  } else if (id == ${BLOCK.BIRCH_WOOD} || id == ${BLOCK.ASPEN_LOG}) {
    if (f == 2 || f == 3) {
      float ring = floor(max(abs(pix.x-7.5), abs(pix.y-7.5)));
      color = vec3(.78,.65,.44) * (.86 + .065*mod(ring,3.));
    } else if (mod(pix.y,4.) < 1. && hash(vec2(floor(pix.x/4.),pix.y) + block) > .47) {
      color *= .44;
    }
  } else if (id == ${BLOCK.WALNUT_PLANKS}) {
    float row = floor(pix.y/4.);
    if (mod(pix.y,4.) < 1. || mod(pix.x+row*7.,16.) < 1.) color *= .63;
    else pattern += (hash(vec2(floor(pix.x/5.),pix.y)+block)-.5) * .12;
  } else if (id == ${BLOCK.COPPER} || id == ${BLOCK.STEEL}) {
    bool edge = pix.x > 14. || pix.y > 14.;
    bool rivet = mod(pix.x,11.) == 2. && mod(pix.y,11.) == 2.;
    color *= edge || rivet ? .67 : (pix.x < 1. || pix.y < 1. ? 1.12 : 1.);
    if (id == ${BLOCK.STEEL} && pix.y == 7.) color *= .79;
    pattern *= .45;
  } else if (id == ${BLOCK.CERAMIC_TILE}) {
    vec2 cell = mod(pix, 8.);
    if (cell.x > 6. || cell.y > 6.) color = mix(color,vec3(.79,.8,.71),.8);
    else if (cell.y == 1. && cell.x < 5.) color *= 1.12;
    pattern *= .4;
  } else if (id >= ${BLOCK.CORAL_STUCCO} && id <= ${BLOCK.ROSE_STUCCO}) {
    pattern *= .37;
    color *= .98 + .035 * fleck;
  } else if (id == ${BLOCK.TEAL_SHUTTERS}) {
    float slat = mod(pix.y, 3.);
    float frame = step(min(pix.x, 15.-pix.x), 1.) + step(min(pix.y, 15.-pix.y), 1.);
    if (frame < .5) color *= slat < 1. ? .63 : slat < 2. ? 1.16 : .93;
    pattern *= .32;
  } else if (id == ${BLOCK.BARREL_TILE}) {
    float rib = cos(6.28318 * (pix.x+.5)/5.33);
    color *= .96 + .16*rib;
    if (mod(pix.y, 8.) < 1.) color *= .85;
    pattern *= .5;
  } else if (id == ${BLOCK.MAJOLICA}) {
    vec2 p = abs(mod(pix,8.) - 3.5);
    float diamond = p.x + p.y;
    if (diamond < 1.1 || (diamond > 3.5 && diamond < 5.5)) color = vec3(.925,.888,.74);
    if (p.x > 3. || p.y > 3.) color *= .78;
    pattern *= .18;
  } else if (id == ${BLOCK.TERRAZZO}) {
    // Stone chips on the polished face, lime plaster on the soffit below.
    if (f == 3) color = vec3(.90,.87,.77);
    else {
      if (fleck > .84 && grain > .48) color = mix(color, vec3(.98,.94,.84), .38);
      if (grain < .035) color *= .88;
    }
    pattern *= .18;
  } else if (id == ${BLOCK.STRIPED_AWNING}) {
    if (mod(pix.x, 8.) < 4.) color = vec3(.95,.875,.735);
    pattern *= .32;
  } else if (id == ${BLOCK.PALM_TRUNK}) {
    float ring = mod(pix.y + floor(abs(pix.x-7.5)*.23), 5.);
    color *= ring < 1. ? .74 : ring < 2. ? 1.13 : 1.;
    if (f == 2 || f == 3) color = vec3(.80,.705,.515) * (.95 + .08*fleck);
  } else if (id == ${BLOCK.PALM_FRONDS}) {
    float rib = mod(pix.y + abs(pix.x-7.5)*.85, 4.);
    color *= pix.x == 7. ? 1.17 : .85 + .22*step(1.5, rib) + .08*fleck;
  } else if (id == ${BLOCK.MOSS}) {
    if (fleck < .48) color = mix(color, vec3(.43,.45,.40), .85);
    if (grain > .84) color *= 1.1;
  } else if (id == ${BLOCK.MEADOW_TURF}) {
    if (f != 2 && (f == 3 || pix.y < 10. + floor(fleck * 3.))) color = vec3(.44,.34,.22);
    else if (fleck < .16) color = mix(color,vec3(.71,.73,.42),.62);
  } else if (id == ${BLOCK.PINE_DUFF}) {
    vec2 needles = vec2(mod(pix.x + 2.*pix.y, 8.), floor(pix.y / 4.));
    if (needles.x < 1.5 && hash(needles.yy + block) > .3) color *= 1.3;
    if (fleck < .22) color *= .74;
  } else if (id == ${BLOCK.WILLOW_FOLIAGE}) {
    float leaf = hash(vec2(floor(pix.x*.5),floor((pix.y+pix.x)*.23)) + block);
    color *= .78 + leaf*.36;
    if (leaf > .84) color += vec3(.08,.09,.055);
  } else if (id == ${BLOCK.HEATHER}) {
    if (fleck > .73 && grain > .36) color = mix(vec3(.57,.33,.47),vec3(.81,.60,.71),grain);
    else color *= .82 + .25*grain;
  } else if (id == ${BLOCK.OBSIDIAN}) {
    float fracture = mod(pix.x + floor(pix.y*.67) + floor(sin(pix.y*.5)*1.4) + 16., 13.);
    color *= .74 + .26*fleck;
    if (fracture < 1.) color = mix(color,vec3(.47,.37,.59),.58);
  }
`;
