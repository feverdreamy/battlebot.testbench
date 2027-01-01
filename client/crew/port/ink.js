// Hand-inked cartoon gloves, 1931 style, on a real hand underneath. A hand is a palm, three fingers and a thumb, bent by
// a few numbers (POSES), so it can slide from any shape to any other and turn any way round. It is still drawn flat:
// black line, white glove, a wobble on every drawing. The line thickens where one part passes in front of another.
let sd = 1; const r01 = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
const curve = p => { if (p.length === 2) return (t => [p[0][0] + (p[1][0] - p[0][0]) * t, p[0][1] + (p[1][1] - p[0][1]) * t]); if (p.length === 3) return t => { const a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; return [a * p[0][0] + b * p[1][0] + c * p[2][0], a * p[0][1] + b * p[1][1] + c * p[2][1]]; }; return t => { const a = (1 - t) ** 3, b = 3 * t * (1 - t) ** 2, c = 3 * t * t * (1 - t), d = t ** 3; return [0, 1].map(k => a * p[0][k] + b * p[1][k] + c * p[2][k] + d * p[3][k]); }; };

// --- the hand: each finger is [bend at the knuckle, curl along it, lean sideways, length], the thumb [out, forward] where it starts and where it ends up, then its length;
// then cup (outer knuckles come forward) and how the wrist bends (forward, sideways). x is the thumb's side, y the fingers, z out of the palm.
const p = (i, m, l, t, cup = 0, wx = 0, wy = 0) => Float32Array.from([...i, ...m, ...l, ...t, cup, wx, wy]);
export const POSES = {
  open: p([.06, .22, .24, 1], [.02, .16, .0, 1], [.06, .24, -.26, 1], [.95, .30, .55, .22, 1]),
  loose: p([.32, .75, .13, .97], [.40, .85, .0, .97], [.46, .95, -.15, .97], [.85, .55, .30, .55, .95], .15),
  spread: p([-.06, .08, .50, 1.04], [-.08, .05, .0, 1.04], [-.06, .10, -.52, 1.04], [1.35, .12, 1.10, .0, 1.08]),
  point: p([.0, .06, .05, 1.10], [1.18, 2.35, .02, .92], [1.12, 2.40, -.04, .90], [.55, .95, -.75, .75, .95], .1),
  grip: p([.92, 2.35, .06, 1.12], [.92, 2.40, .0, 1.12], [.92, 2.40, -.06, 1.12], [.75, 1.05, -.60, .85, 1.02], .0),
  flat: p([.03, .10, .02, 1.02], [.02, .08, .0, 1.02], [.04, .12, -.03, 1.0], [.42, .28, .06, .18, .95]),
  pinch: p([.62, 1.05, -.02, 1.02], [.34, .55, -.06, 1], [.18, .40, -.26, 1], [.45, .98, .10, .70, 1.12], .1),
  snap: p([.10, .35, .16, 1], [.86, 1.10, .10, 1.02], [1.15, 2.2, -.08, .95], [.40, 1.10, .02, .85, 1.12], .1),
  snapped: p([-.04, .06, .10, 1.06], [1.05, 2.45, .02, .95], [1.10, 2.35, -.06, .92], [1.35, .15, 1.0, -.05, 1.06]),
  thumbs: p([1.10, 2.50, .03, .95], [1.12, 2.50, .0, .97], [1.12, 2.45, -.03, .92], [1.30, .10, 1.62, -.14, 1.12]),
  lift: p([.18, .62, .20, 1], [.26, .70, .0, 1], [.30, .72, -.24, .98], [1.10, .48, .70, .50, 1.02], .3, -.12),
  claw: p([-.15, 2.0, .42, 1.12], [-.20, 2.05, .0, 1.14], [-.12, 2.0, -.44, 1.12], [1.35, .35, .30, 1.0, 1.1], .25),
  peace: p([-.02, .08, .26, 1.08], [-.02, .08, -.20, 1.06], [1.12, 2.40, -.08, .90], [.45, .98, -.80, .72, 1.02], .1),
  fist: p([1.10, 2.50, .04, .95], [1.12, 2.52, .0, .97], [1.12, 2.48, -.04, .93], [.60, 1.0, -.85, .72, 1.0], .1),
  hook: p([.55, 2.3, .03, 1], [.58, 2.35, .0, 1], [.62, 2.35, -.04, .98], [.80, .55, .20, .55, .98], .1),
  ell: p([-.02, .04, .04, 1.08], [1.15, 2.40, .0, .92], [1.10, 2.40, -.04, .90], [1.50, .05, 1.52, .0, 1.12], .1),
};
export const JOINTS = POSES.open.length, TIP = 5, PARTS = 54, HAND_NODES = PARTS; // node layout: 24 fingers, 6 palm, 2 wrist, 12 cuff, 6 stitches, 2 sleeve, 1 cuff middle, 1 its axis
const KN = [[.262, .165, 0], [.006, .235, -.012], [-.250, .150, 0]], FL = [.71, .77, .66], FR = [[.148, .172], [.154, .178], [.144, .166]], HEEL = [[.150, -.265, .015], [0, -.315, 0], [-.150, -.265, 0]], WR = [0, -.40, 0];
export const CUFFS = { rolled: { r: .262, t: .118, y: -.665 }, double: { r: .262, t: .078, y: -.72, two: 1 }, frill: { r: .285, t: .100, y: -.665, wave: .036 }, gauntlet: { r: .40, t: .062, y: -.98, cone: 1 }, slim: { r: .222, t: .070, y: -.60 } };
// the styles a visitor can ask for: a cuff, and what sort of hand is in it. mitt: one warm bag for all the fingers; pads and tips: coloured in with the cuff; seams: joints across the fingers
const NC = { r: .2, t: -9, y: -.60, none: 1 }; Object.assign(CUFFS, { glove: CUFFS.rolled, mitten: { ...CUFFS.double, mitt: 1 }, paw: { ...NC, paw: 1, pads: 1 }, claw: { ...CUFFS.slim, claw: 1, tips: 1 }, robot: { ...CUFFS.gauntlet, r: .33, y: -.86, robot: 1, seams: 1 }, bare: NC });
const HANDW = { mitt: { x: .66, l: .98, r: [1.16, 1.12] }, paw: { x: 1.02, l: .60, r: [1.12, 1.06] }, claw: { x: .96, l: 1.16, taper: [1, 1, .96, .74, .42, .10] }, robot: { x: 1, l: 1, r: [.90, .86] } };
// bend a hand: j = the numbers above, side = 1 right, -1 left. Writes PARTS nodes of [x, y, z, radius] in hand units
export function bend(j, side, cuff, out) {
  const N = 5; let k = 0; const put = (x, y, z, r) => { out[k] = x * side; out[k + 1] = y; out[k + 2] = z; out[k + 3] = r; k += 4; }; const cup = j[17], H = cuff.mitt ? HANDW.mitt : cuff.paw ? HANDW.paw : cuff.claw ? HANDW.claw : cuff.robot ? HANDW.robot : null, one = cuff.mitt, tip = [];
  for (let f = 0; f < 3; f++) { const J = one ? 0 : f * 4 /* in a mitten the first finger speaks for all of them */, a = j[J], b = j[J + 1], s = one ? j[2] * .15 : j[f * 4 + 2], L = FL[f] * j[J + 3] / N * (H ? H.l : 1), S = Math.sin(s), C = Math.cos(s), K = KN[f]; let x = K[0] * (H ? H.x : 1), y = K[1], z = K[2] + cup * Math.abs(K[0]) * .4; for (let i = 0; i <= N; i++) { put(x, y, z, (FR[f][0] + (FR[f][1] - FR[f][0]) * i / N) * (!H ? 1 : H.taper ? H.taper[i] : H.r[0] + (H.r[1] - H.r[0]) * i / N)); if (cuff.pads && i === N) tip.push([x, y - Math.sin(a + b) * .12, z + Math.cos(a + b) * .12]); const q = a + b * (i + .5) / N, c = Math.cos(q) * L; x += S * c; y += C * c; z += Math.sin(q) * L; } }
  { const L = .60 * j[16] / N; let x = .235, y = -.175, z = .05; for (let i = 0; i <= N; i++) { put(x, y, z, (.150 + .026 * i / N) * (cuff.claw ? HANDW.claw.taper[i] : 1)); const u = (i + .5) / N, a = j[12] + (j[14] - j[12]) * u, b = j[13] + (j[15] - j[13]) * u; x += Math.sin(a) * Math.cos(b) * L; y += Math.cos(a) * Math.cos(b) * L; z += Math.sin(b) * L; } }
  for (let f = 0; f < 3; f++) { put(KN[f][0] * .93, KN[f][1] - .015, KN[f][2] + cup * Math.abs(KN[f][0]) * .4, .176); put(HEEL[f][0], HEEL[f][1], HEEL[f][2], .196); }
  const ca = Math.cos(j[18]), sa = Math.sin(j[18]), cb = Math.cos(j[19]), sb = Math.sin(j[19]), rot = (x, y, z) => { y -= WR[1]; let Y = y * ca - z * sa, Z = y * sa + z * ca, X = x * cb - Y * sb; Y = x * sb + Y * cb; return [X, Y + WR[1], Z]; }; // the cuff follows the arm that is not there
  put(WR[0], WR[1], WR[2], .208); put(...rot(0, cuff.cone || cuff.two ? -.56 : cuff.y + .02, 0), .215);
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28319 + .26, w = cuff.wave ? cuff.wave * (i & 1 ? 1 : -1) : 0, up = cuff.wave ? (i & 1 ? -.03 : .03) : 0; put(...rot(Math.cos(a) * (cuff.r + w), cuff.y + up, Math.sin(a) * (cuff.r + w) * .92), cuff.t); }
  for (let f = 0; f < 3; f++) { const x = (1 - f) * .150; if (cuff.pads) { put(...tip[f], .098); put(...tip[f], .098); continue; } if (cuff.none || cuff.robot || one) { put(0, 0, -9, -9); put(0, 0, -9, -9); continue; } put(x * 1.12, .105 + (f === 1 ? .045 : 0), -.170, .020); put(x * .92, -.115, -.196, .034); }
  if (cuff.cone) { put(...rot(0, -.55, 0), .225); put(...rot(0, cuff.y + .02, 0), cuff.r - .01); } else if (cuff.two) { put(...rot(0, -.56, 0), .235); put(...rot(0, cuff.y + .02, 0), .25); } else if (cuff.pads) { put(-.09, -.10, .20, -.15); put(.09, -.10, .20, -.15); } else { put(0, 0, 0, -9); put(0, 0, 0, -9); }
  put(...rot(0, cuff.y, 0), cuff.r); const o = rot(0, WR[1] - 1, 0); put(o[0], o[1] - WR[1], o[2], 0); return out;
}
// turn it to face the camera. m = the hand's three axes as the camera sees them (9 numbers, x y z columns), st = [x, y, amount] stretches it along a fast move. box gets [left, bottom, right, top]
export function face(src, m, out, box, st) {
  let x0 = 9, y0 = 9, x1 = -9, y1 = -9; const k = st ? st[2] : 0, vx = st ? st[0] : 0, vy = st ? st[1] : 0; for (let i = 0; i < PARTS; i++) { const o = i * 4, x = src[o], y = src[o + 1], z = src[o + 2]; let X = m[0] * x + m[3] * y + m[6] * z, Y = m[1] * x + m[4] * y + m[7] * z; const Z = m[2] * x + m[5] * y + m[8] * z; let r = src[o + 3]; if (i < PARTS - 1) { const g = 1 + .10 * Z; X *= g; Y *= g; if (r > 0) r *= g; if (k) { const a = X * vx + Y * vy, bx = X - a * vx, by = Y - a * vy; X = vx * a * (1 + k) + bx * (1 - k * .3); Y = vy * a * (1 + k) + by * (1 - k * .3); } if (r > 0) { if (X - r < x0) x0 = X - r; if (Y - r < y0) y0 = Y - r; if (X + r > x1) x1 = X + r; if (Y + r > y1) y1 = Y + r; } } out[o] = X; out[o + 1] = Y; out[o + 2] = Z; out[o + 3] = r; }
  box[0] = x0; box[1] = y0; box[2] = x1; box[3] = y1; return out;
}
// The drawing itself. ink(p, px, z) -> how white, how much cuff, how shaded, how solid; z = depth of that bit of the hand
export const HAND = /* glsl */`
uniform vec4 uN[${PARTS}],uKit; uniform vec2 uLs; uniform float uBoil,uTips; // uKit: a mitten, seams across the fingers, pads, no cuff
struct Bit { float d,e,z,t; vec2 n; };
float cov(float d,float px){ return clamp(.5-d/px,0.,1.); }
float seg(vec2 p,vec4 a,vec4 b,out float h,out vec2 q){ vec2 e=b.xy-a.xy; q=p-a.xy; h=clamp(dot(q,e)/(dot(e,e)+1e-6),0.,1.); q-=e*h; return length(q)-mix(a.w,b.w,h); }
Bit limb(vec2 p,int a,int n){ Bit B; B.d=9.; B.z=-9.; B.e=0.; B.t=0.; B.n=vec2(0.); for(int i=0;i<n;i++){ vec4 u=uN[a+i],v=uN[a+i+1]; float h; vec2 q; float d=seg(p,u,v,h,q),z=mix(u.z,v.z,h),r=mix(u.w,v.w,h); if(d<B.d){ B.d=d; B.e=z; B.t=(float(i)+h)/float(n); B.n=q/r; } if(d<0.) B.z=max(B.z,z+sqrt(max(0.,-d*(2.*r+d)))); } return B; }
void more(inout Bit B,float d,float e,float r,vec2 q){ if(d<B.d){ B.d=d; B.e=e; B.n=q/r; } if(d<0.) B.z=max(B.z,e+sqrt(max(0.,-d*(2.*r+d)))); }
float sm(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float lit(vec2 n,float px,float at){ float e=max(.05,px*3.5); return 1.-smoothstep(-e,e,dot(vec3(n*.96,sqrt(max(0.,1.-dot(n,n)*.92))),normalize(vec3(uLs,.62)))-at); }
vec4 ink(vec2 p,float px,out float z){
  p+=.0085*vec2(sin(p.y*6.+uBoil*2.1)+.6*sin(p.y*13.+uBoil*4.7),sin(p.x*7.+uBoil*3.3)+.6*sin(p.x*12.+uBoil*5.9));
  float W=max(.066,1.35*px),w=max(.050,1.05*px),h; vec2 q; vec4 a,b;
  // the mouth of the cuff: an ellipse. Nothing of the wrist sticks out past it
  vec4 mid=uN[52]; vec3 ax=uN[53].xyz; float az=abs(ax.z),mouth; vec2 v=normalize(ax.xy+vec2(0.,1e-4)); q=p-mid.xy; float side=dot(q,v); q=vec2(dot(q,vec2(v.y,-v.x)),side/max(.04,az)); mouth=(length(q)-mid.w)*max(.10,az); float cut=side>0.&&uKit.w<.5?mouth:-9.;
  Bit B[5]; for(int i=0;i<4;i++) B[i]=limb(p,i*6,5);
  Bit P; P.d=9.; P.z=-9.; P.e=0.; P.t=0.; P.n=vec2(0.); float dp=9.; for(int i=0;i<4;i++){ a=uN[24+i*2]; b=uN[25+i*2]; float d=seg(p,a,b,h,q),r=mix(a.w,b.w,h); if(i==3) d=max(d,cut); more(P,d,mix(a.z,b.z,h),r,normalize(q+1e-5)*r*clamp(1.+d/.19,0.,1.4)); dp=sm(dp,d,.13); } P.d=dp; if(dp<0.&&P.z<-8.) P.z=P.e; B[4]=P;
  float D=dp; for(int i=0;i<4;i++) D=sm(D,B[i].d,uKit.x>.5&&i<3?.20:.055);
  // which part is nearest, and a line wherever one lies over another. The line runs thin and stops where the two meet
  int top=4; float zt=P.z,li=0.; for(int i=0;i<4;i++) if(B[i].z>zt){ zt=B[i].z; top=i; } if(zt<-8.) for(int i=0;i<5;i++) if(B[i].d<B[top].d) top=i; vec2 no=vec2(0.);
  for(int i=0;i<5;i++){ no+=B[i].n*exp(-24.*max(0.,B[i].d-D)); if(abs(B[i].d)>w+px*2.) continue; float s=i<4?smoothstep(-.02,.22,B[i].t):1.,over=0.; for(int j=0;j<5;j++) if(j!=i&&!(uKit.x>.5&&i!=3&&j!=3)){ float in_=smoothstep(.012,-.022,B[j].d); s*=1.-in_*(i<4?smoothstep(.05,.13,B[j].z-B[i].e):1.-smoothstep(.03,.13,B[i].e-B[j].e)); over=max(over,cov(B[j].d+.004,px)); } if(s>.06) li=max(li,cov(abs(B[i].d+w*.12)-w*.5*s,px)*over*smoothstep(.06,.18,s)*smoothstep(-.005,-.05,D)); }
  Bit T=B[top]; if(zt<-8.) zt=T.e; float sh=lit(T.n,px,.10);
  if(uKit.y>.5&&top<4) for(int i=0;i<2;i++) li=max(li,cov(abs(T.t-(i==0?.34:.68))*.72-w*.30,px)*smoothstep(-.01,-.05,D));
  float pad=0.; if(uKit.z>.5) for(int i=0;i<4;i++){ a=i<3?uN[44+i*2]:uN[50]; b=i<3?uN[45+i*2]:uN[51]; seg(p,a,b,h,q); pad=max(pad,cov(length(q)-abs(a.w),px)*smoothstep(-.17,-.10,mix(a.z,b.z,h)-zt)); }
  // three stitches on the back
  else for(int i=0;i<3;i++){ a=uN[44+i*2]; b=uN[45+i*2]; seg(p,a,b,h,q); li=max(li,cov(length(q)-max(mix(a.w,b.w,h),px*.55),px)*smoothstep(-.09,-.03,mix(a.z,b.z,h)-zt)*smoothstep(.13,.05,px)); }
  vec4 hand=vec4(1.-li,max(pad,uTips*smoothstep(.60,.64,T.t)*step(float(top),3.5)),sh,cov(D,px));
  // the cuff, all the way round, and the dark inside when you can see up it
  Bit C=limb(p,32,11); a=uN[43]; b=uN[32]; { float d=seg(p,a,b,h,q); more(C,d,mix(a.z,b.z,h),mix(a.w,b.w,h),q); } if(uN[50].w>0.){ a=uN[50]; b=uN[51]; float d=max(max(seg(p,a,b,h,q),cut),ax.z>.04?-mouth:-9.); more(C,d,mix(a.z,b.z,h)+.06,mix(a.w,b.w,h),q); }
  vec4 cuff=vec4(1.,1.,lit(C.n,px,.12)-.6*(1.-lit(C.n,px,.94)),cov(C.d,px));
  no+=C.n*exp(-24.*max(0.,C.d-min(C.d,D))); float Wo=W*(1.+.34*dot(normalize(no+1e-5),vec2(.5,-.86)));
  float zc=C.d<0.?C.z:C.e,zh=D<0.?zt:T.e,f=smoothstep(-.03,.03,zc-zh); if(D>=W) f=1.; if(C.d>=W) f=0.;
  float ho=ax.z>.04&&px<.2&&uKit.w<.5?cov(mouth,px)*(top==4?1.:1.-smoothstep(.0,.12,zh-(mid.z-side*length(ax.xy)/ax.z))):0.; // looking into an empty glove
  float oh=cov(D-Wo,px),oc=cov(C.d-Wo*.92,px); vec3 hc=mix(vec3(0.),hand.xyz,hand.w),cc=mix(vec3(0.),cuff.xyz,cuff.w); hc=mix(hc,vec3(0.),ho);
  vec4 c; c.xyz=mix(mix(cc*oc,hc,oh),mix(hc*oh,cc,oc),f); z=D>=W?zc:C.d>=W?zh:max(zh,zc); c.w=max(max(oh,oc),ho); return c;
}`;

// --- small drawings that pop up round the hands: data, not colour. red = how white, green = cuff colour, blue = shade
const RES = 384, VIEW = 2.7; export const CARD = VIEW;
// f = stroke [points, thin, fat]; c = blob [x, y, r]
const f = (p, a = .135, b = .165) => ({ f: p, a, b }), c = (x, y, r) => ({ f: [[x, y], [x + .001, y]], a: r, b: r });
const FX = {
  // added for the workshop: something is wrong, something is not clear, this is hard work, that is it
  ask: (g, L) => blobs(g, [f([[-.38, .36], [-.1, .74], [.36, .5], [.1, .1], [.02, -.18]], .12, .12), c(.02, -.62, .15)], L, 1),
  burst: (g, L) => { const n = 9 + (r01() * 4 | 0), a0 = r01() * 6; for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283 + (r01() - .5) * .3, l0 = .42 + r01() * .14, l1 = .84 + r01() * .4; wedge(g, a, l0, l1, .05 + r01() * .045, L); } },
  star: (g, L) => { const n = 8, a0 = r01(); const shape = k => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = a0 + i / n * 3.1416, r = (i & 1 ? .5 : 1.02 + (i % 4 ? 0 : .14)) * k; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); }; shape(1); g.fillStyle = '#000'; g.fill(); shape(.84); g.fillStyle = '#f00'; g.fill(); },
  note: (g, L) => blobs(g, [f([[.12, -.55], [.14, .62]], .045, .045), f([[.14, .62], [.42, .5], [.44, .18]], .06, .05), c(-.08, -.55, .2)], L, 1), z: (g, L) => blobs(g, [f([[-.4, .45], [.4, .45]], .09, .09), f([[.4, .45], [-.4, -.45]], .09, .09), f([[-.4, -.45], [.42, -.45]], .09, .09)], L), bang: (g, L) => blobs(g, [f([[.02, .85], [0, -.2]], .2, .1), c(0, -.62, .15)], L), what: (g, L) => blobs(g, [f([[-.36, .5], [-.3, 1.0], [.6, .9], [.0, .0]], .12, .12), c(-.02, -.5, .14)], L), heart: (g, L) => blobs(g, [f([[-.27, .3], [0, -.55]], .32, .1), f([[.27, .3], [0, -.55]], .32, .1)], L), sweat: (g, L) => { for (const a of [2.2, 1.57, .94]) wedge(g, a, .5, .95, .09, L); }, swirl: (g, L) => blobs(g, [f([[0, 0], [.4, .3], [.1, .7], [-.4, .4]], .05, .07), f([[-.4, .4], [-.8, .0], [-.3, -.6], [.3, -.45]], .07, .05)], L, 1),
};
function wedge(g, a, l0, l1, w, L) { const C = Math.cos(a), S = Math.sin(a), q = (l, o) => [C * l - S * o, S * l + C * o]; g.fillStyle = '#000'; g.beginPath(); g.moveTo(...q(l0, 0)); g.quadraticCurveTo(...q((l0 + l1) / 2, w * 1.4), ...q(l1, 0)); g.quadraticCurveTo(...q((l0 + l1) / 2, -w * 1.4), ...q(l0, 0)); g.fill(); }
const jig = (p, k) => p.map(([x, y]) => [x + (r01() - .5) * k, y + (r01() - .5) * k]);
function sweep(g, F, grow, ox = 0, oy = 0) { const q = curve(F.p), n = 26; g.beginPath(); for (let i = 0; i <= n; i++) { const t = i / n, [x, y] = q(t), r = F.a + (F.b - F.a) * t + grow; g.moveTo(x + ox + r, y + oy); g.arc(x + ox, y + oy, Math.max(.004, r), 0, 6.2832); } g.fill(); }
let tmp = null; function blobs(g, list, L, solid) { const J = list.filter(e => e.f).map(e => ({ p: jig(e.f, L.k), a: e.a * (1 + (r01() - .5) * L.k), b: e.b * (1 + (r01() - .5) * L.k) })); if (!J.length) return; const lw = L.w * (.9 + .2 * r01()); g.fillStyle = '#000'; for (const F of J) sweep(g, F, lw, lw * .22, -lw * .34); if (solid) return; const cv = tmp ??= Object.assign(document.createElement('canvas'), { width: RES, height: RES }), t = cv.getContext('2d'); t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, RES, RES); t.setTransform(g.getTransform()); t.fillStyle = '#f0f'; for (const F of J) sweep(t, F, 0); t.globalCompositeOperation = 'source-atop'; t.fillStyle = '#f00'; for (const F of J) sweep(t, F, .0, -.045, .055); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(cv, 0, 0); g.restore(); }
const cache = new Map(); export const MARKS = Object.keys(FX);
export function drawing(name, frame) { const key = name + frame; if (cache.has(key)) return cache.get(key); sd = 97 + frame * 7919 + [...name].reduce((s, q) => s * 31 + q.charCodeAt(0), 7) % 99991; const cv = Object.assign(document.createElement('canvas'), { width: RES, height: RES }), g = cv.getContext('2d'); g.setTransform(RES / VIEW, 0, 0, -RES / VIEW, RES / 2, RES / 2); (FX[name] || FX.star)(g, { w: .075, k: .05 }); cache.set(key, cv); return cv; }
