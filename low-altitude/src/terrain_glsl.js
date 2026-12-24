// Shader code of ground, roads, slabs and rails. Everything is world-space; one low-res pixel is about .04 units.
export const COMMON = `
uniform sampler2D tN,tG; uniform vec4 uCov; uniform vec3 uLine; uniform float uFar;
vec3 gN=vec3(0.,1.,0.); float gR=.9, gM=0., gPud=0., gFade=1.;
vec2 r1(vec2 p){ return vec2(p.x*.8-p.y*.6,p.x*.6+p.y*.8); }
vec2 r2(vec2 p){ return vec2(p.x*.28-p.y*.96,p.x*.96+p.y*.28); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float band(float d,float w){ return 1.-smoothstep(w,w+.045,abs(d)); }
// rain rings: gradient of the surface
vec2 rings(vec2 p){ vec2 g=vec2(0.); for(int k=0;k<2;k++){ vec2 q=p*(k==0?1.7:2.3)+float(k)*7.3, c=floor(q), f=fract(q); float h=h21(c+float(k)*31.), t=uTime*(.8+.5*h)+h*17., n=floor(t); t-=n; vec2 o=vec2(h21(c+n*1.7),h21(c+n*3.1+9.))*.5+.25; vec2 d=f-o; float r=length(d), w=t*.42; float a=(1.-t)*smoothstep(.09,.0,abs(r-w)); g+=d/max(r,.02)*a*sign(w-r+.02); } return g; }
// distance into the darkness beyond the edge of the map
float edgeFade(vec3 w){ float d=max(abs(w.x),abs(w.z)); return 1.-smoothstep(134.,186.,d+10.*(texture2D(tN,w.xz/47.).r-.5))*(1.-uFar); }
// slabs of size s: x = joint line, y = tone of this slab, z = second random number
vec3 slabs(vec2 p,vec2 s,float w){ vec2 c=floor(p/s), f=(fract(p/s)-.5)*s; vec2 e=s*.5-abs(f); float d=min(e.x,e.y); return vec3(1.-smoothstep(w*.5,w*.5+.035,d),h21(c),h21(c+37.)); }
`;

export const GROUND = `${COMMON}
varying vec3 vNw; uniform sampler2D tW0,tW1,tW2,tH; uniform vec3 uPa[10],uPb[10]; uniform vec4 uTer,uTer2; // strata bands per unit, strata strength, steepness limit, ripples | snowy, desert, city-like walls, -
vec3 rockFace(vec3 P,vec3 n,vec4 A,vec4 C,inout vec3 N){
  float wx=smoothstep(-.12,.12,abs(n.x)-abs(n.z)); vec2 qx=vec2(P.z,P.y), qz=vec2(P.x+17.,P.y); float top=smoothstep(.72,.95,n.y);
  vec2 k=vec2(1.,1.5); vec4 a=mix(texture2D(tN,qz*k/8.),texture2D(tN,qx*k/8.),wx), b=mix(texture2D(tN,qz*k/3.1+.4),texture2D(tN,qx*k/3.1+.4),wx), v=mix(texture2D(tN,qz*vec2(1.,.24)/3.6),texture2D(tN,qx*vec2(1.,.24)/3.6),wx);
  vec4 t=texture2D(tN,r1(P.xz)/6.); a=mix(a,t,top); b=mix(b,texture2D(tN,r2(P.xz)/2.9),top); v=mix(v,t,top);
  vec2 g=mix(mix(texture2D(tG,qz*k/8.).xy,texture2D(tG,qx*k/8.).xy,wx),texture2D(tG,r1(P.xz)/6.).xy,top)+.5*mix(mix(texture2D(tG,qz*k/3.1+.4).xy,texture2D(tG,qx*k/3.1+.4).xy,wx),texture2D(tG,r2(P.xz)/2.9).xy,top);
  float s=(P.y+(C.r-.5)*1.7+(A.r-.5)*.5+(P.x-P.z)*.018+(b.r-.5)*.22)*uTer.x, i=floor(s), f=s-i, w=.35+.4*h21(vec2(i,3.)); float hb=h21(vec2(i,11.)), hs=f<w?hb:fract(hb*7.3+.31), e=f<w?f/w:(f-w)/(1.-w), hh=f<w?w:1.-w; hh/=uTer.x;
  float lip=smoothstep(1.-.09/hh,1.,e), under=1.-smoothstep(0.,.1/hh,e); float st=uTer.y*(1.-top);
  float m=clamp(a.r*.62+b.r*.4-.02,0.,1.); vec3 c=mix(uPb[0],uPa[0],smoothstep(.2,.8,m));
  c*=mix(1.,.45+1.05*hs,st); c*=1.-.16*st*(1.-smoothstep(.0,.12,abs(fract(e*hh*5.+a.r*.8)-.5)))*step(.4,hs); c=mix(c,c*vec3(1.12,.94,.82),st*step(.6,fract(hs*5.7)));
  float cr=1.-smoothstep(.02,.13,v.b); c*=1.-.5*cr*(1.-top*.4); c*=.86+.28*b.a; c*=mix(1.,.55,under*st); c*=mix(1.,1.25,lip*st*(1.-cr));
  vec3 T=wx>.5?vec3(0.,0.,1.):vec3(1.,0.,0.); vec3 bump=mix(T*g.x+vec3(0.,g.y,0.),vec3(g.x,0.,g.y),top)*mix(.62,.3,st); N=normalize(n-bump+vec3(0.,(lip*.55-under*.45)*st,0.));
  return c; }
vec3 groundColor(){
  vec3 P=wPos; vec2 p=P.xz; vec3 ns=normalize(vNw), ng=normalize(cross(dFdx(P),dFdy(P))); if(ng.y<0.) ng=-ng; vec3 n0=normalize(mix(ns,ng,.75*smoothstep(.985,.93,dot(ns,ng))*step(.02,texture2D(tW1,(P.xz+140.5)/281.).y+texture2D(tW1,(P.xz+140.5)/281.).z)+.25*smoothstep(.97,.9,dot(ns,ng))));
  vec4 A=texture2D(tN,p/11.), B=texture2D(tN,r1(p)/4.3+.3), C=texture2D(tN,r2(p)/61.+.1), F=texture2D(tN,r1(p)/2.2);
  vec2 uv=(p+140.5)/281., wp=(vec2(A.r,B.r)-.5)*2.2+(vec2(F.a,F.r)-.5)*.5; vec4 w0=texture2D(tW0,uv+wp/281.), w1=texture2D(tW1,uv+wp/281.), w2=texture2D(tW2,uv+wp/281.), m1=texture2D(tW1,uv+(vec2(B.r,A.r)-.5)*.16/281.), aux=texture2D(tW2,uv);
  float mt=m1.y+m1.z+m1.w, crumb=(F.a-.5)*.14+(B.r-.5)*.22, man=smoothstep(.45,.55,mt+crumb*step(.01,mt)*step(mt,.99));
  float macro=smoothstep(.15,.85,C.r), cav=aux.z, flat_=smoothstep(.93,.985,n0.y); gFade=edgeFade(P);
  // natural ground: the type with the highest weight + its own noise wins, with a narrow blend
  float ws[7]; ws[0]=w0.x+.5*(B.b-.4)*step(.004,w0.x); ws[1]=w0.y+.5*(A.r-.5)*step(.004,w0.y); ws[2]=w0.z+.5*(.5-A.r)*step(.004,w0.z); ws[3]=w0.w+.6*(B.r-.45)*step(.004,w0.w); ws[4]=w1.x+.8*(F.r-.5)*step(.004,w1.x); ws[5]=w2.x+.7*(B.g-.3)*step(.004,w2.x); ws[6]=w2.y;
  float mx=.02; for(int i=0;i<7;i++) mx=max(mx,ws[i]); float sum=0.; for(int i=0;i<7;i++){ ws[i]=clamp((ws[i]-mx+.14)/.14,0.,1.); sum+=ws[i]; } if(sum<.01){ ws[1]=1.; sum=1.; }
  vec3 c=vec3(0.); vec2 g=vec2(0.); float rough=0.; vec4 Gn=texture2D(tG,p/11.), Gf=texture2D(tG,r1(p)/4.3+.3); vec2 gf=vec2(Gf.x*.8+Gf.y*.6,-Gf.x*.6+Gf.y*.8), gp=vec2(Gf.z*.8+Gf.w*.6,-Gf.z*.6+Gf.w*.8);
  float peb=smoothstep(.25,.7,B.g);
  if(ws[0]>0.){ float k=ws[0]; vec4 Q=texture2D(tN,r2(p)/19.+.7), Qg=texture2D(tG,r2(p)/19.+.7); vec2 qg=vec2(Qg.x*.28+Qg.y*.96,-Qg.x*.96+Qg.y*.28); // worn ledges: contour steps of a slow noise, broken by cracks, with soil in the hollows
    float lv=Q.r*7.+(B.r-.5)*.8+(F.a-.5)*.12, li=floor(lv), lf=lv-li, ed=smoothstep(.0,.05,lf)*(1.-smoothstep(.05,.2,lf)); vec3 q=mix(uPb[0],uPa[0],clamp(.18+.5*h21(vec2(li,5.))+.55*(A.r-.35),0.,1.)); float cr=1.-smoothstep(.015,.07,A.b); q*=(1.-.45*cr)*(.9+.2*F.a); q*=1.-.3*(1.-smoothstep(0.,.05,1.-lf))*1.; q*=1.+.22*ed;
    float so=smoothstep(.56,.66,A.r*.35+(1.-Q.r)*.5+B.r*.2+(.5-cav)*.8); q=mix(q,mix(mix(uPb[1],uPa[1],B.r),mix(uPb[4],uPa[4],B.r),uTer2.z)*(.9+.2*F.a)*(1.+.25*peb),so*.85); c+=q*k; g+=(mix(Gn.xy*.35+gf*.28+qg*ed*1.3,gf*.2+gp*.14,so))*k; rough+=.92*k; }
  if(ws[1]>0.){ float k=ws[1]; float m=smoothstep(.2,.8,A.r*.55+macro*.3+B.r*.2); vec3 q=mix(uPb[1],uPa[1],m); q*=.9+.2*F.a; q=mix(q,mix(q,uPa[0],.6)*1.12,peb*smoothstep(.35,.6,A.r)); float cr=(1.-smoothstep(.015,.07,A.b))*smoothstep(.6,.75,C.a*.3+macro*.8); q*=1.-.35*cr; c+=q*k; g+=(gf*.35+Gn.xy*.3+gp*.16*smoothstep(.35,.6,A.r))*k; rough+=.95*k; }
  if(ws[2]>0.||ws[3]>0.){ vec2 d=normalize(vec2(.83,.56)); float msk=smoothstep(.38,.62,texture2D(tN,p/31.+.2).r)*uTer.w*flat_; float ph=dot(p,d)*(16.)+(A.r-.5)*17.+(C.r-.5)*30.+(B.r-.5)*3.; float rip=sin(ph)+.35*sin(ph*2.+.9);
    if(ws[2]>0.){ float k=ws[2]; vec3 q=mix(uPb[2],uPa[2],smoothstep(.15,.85,A.r*.42+macro*.62)); q=mix(q,mix(uPa[1],uPa[2],.4),smoothstep(.5,.75,texture2D(tN,r1(p)/37.+.6).r*.7+A.r*.35)*.6); q*=.94+.12*F.a; q*=1.+.07*rip*msk; q=mix(q,uPb[0]*1.15,smoothstep(.55,.8,B.g)*smoothstep(.55,.7,A.r)*.6); c+=q*k; g+=(d*cos(ph)*.2*msk+gf*.13+Gn.xy*.22)*k; rough+=.95*k; }
    if(ws[3]>0.){ float k=ws[3]; float ph2=dot(p,d.yx*vec2(1.,-1.))*5.+(A.r-.5)*16.+C.r*20.; float sas=sin(ph2)*.5+.5; sas*=sas; vec3 q=mix(uPb[3],uPa[3],smoothstep(.1,.75,A.r*.5+macro*.3+cav*.35)); q*=.97+.06*F.a; q*=1.+.03*rip*msk; float cr=smoothstep(.66,.8,B.r)*(1.-macro); q*=1.-.06*cr; c+=q*k; g+=(d*cos(ph)*.11*msk+Gn.xy*.24+gf*.07+d.yx*vec2(1.,-1.)*cos(ph2)*.1*(1.-msk))*k; rough+=(.8-.25*step(.93,F.a))*k; } }
  if(ws[4]>0.){ float k=ws[4]; vec2 s=vec2(p.x-p.y,p.x+p.y); vec4 T=texture2D(tN,s*vec2(.42,.17)), T2=texture2D(tN,s*vec2(.23,.11)+.37); float bl=T.a*.55+T2.r*.6; float cl=smoothstep(.3,.75,B.r*.55+A.r*.5); vec3 q=mix(uPb[4],uPa[4],smoothstep(.25,.85,bl*.6+macro*.45)); q=mix(q,mix(uPa[1],uPa[4],.45),smoothstep(.55,.8,A.r*.6+macro*.4)*.7); q*=mix(.78,1.08,smoothstep(.3,.7,bl))*mix(.72,1.08,cl); c+=q*k; g+=(gf*.3+Gn.xy*.3+(T.a-.5)*.3)*k; rough+=.97*k; }
  if(ws[5]>0.){ float k=ws[5]; vec4 R=texture2D(tN,r2(p)/7.+.6), Rg=texture2D(tG,r2(p)/7.+.6); vec2 rg=vec2(Rg.z*.28+Rg.w*.96,-Rg.z*.96+Rg.w*.28); float bk=h21(floor(r2(p)*1.7+R.r*3.)); vec3 q=mix(uPb[8],uPa[8],smoothstep(.1,.6,R.g*.8+B.g*.5)); q=mix(q,q*mix(vec3(1.25,.82,.66),vec3(1.12),step(.45,bk)),step(.25,R.g)*.7); q*=.62+.6*max(R.g,B.g*.7); q*=.85+.3*F.a; c+=q*k; g+=(rg*.42+gp*.3+gf*.4)*k; rough+=.95*k; }
  if(ws[6]>0.){ float k=ws[6]; vec3 q=mix(uPb[9],uPa[9],smoothstep(.2,.8,A.r*.6+B.r*.4)); q*=.85+.3*peb; c+=q*k; g+=(gf*.4+Gn.xy*.5)*k; rough+=.8*k; }
  c/=sum; g/=sum; rough/=sum;
  // drifts of dust / snow against obstacles and in hollows are lighter, ridges are worn
  c*=mix(.74,1.14,smoothstep(.2,.8,cav));
  // man-made surfaces: crisp
  if(man>.001||mt>.02){ vec3 w=m1.yzw; w=w*w*w*w; w/=max(w.x+w.y+w.z,1e-5); vec3 q=vec3(0.); vec2 mg=vec2(0.); float mr=0., mm=0.; float stain=smoothstep(.45,.85,A.r*.6+C.r*.5), oil=smoothstep(.73,.8,B.r*.6+A.r*.5)*step(.35,h21(floor(p/5.)));
    if(w.x>.01){ vec3 s=slabs(p+.02,vec2(3.),.05); vec3 o=mix(uPb[5],uPa[5],smoothstep(.1,.9,A.r*.45+s.y*.35+C.r*.25)); o*=.93+.14*F.a; o*=1.-.22*stain; float cr=(1.-smoothstep(.012,.05,A.b))*step(.55,s.z); o*=1.-.5*cr; float pt=step(.9,s.z); o*=1.-.13*pt; o*=1.-.55*s.x; vec2 f=fract((p+.02)/3.)*3.; o*=1.+.12*(smoothstep(.13,.07,f.x)+smoothstep(.13,.07,f.y))*(1.-s.x); q+=o*w.x; mg+=(gf*.1+(vec2(s.y,s.z)-.5)*.035)*w.x; mr+=(.86-.1*stain)*w.x; }
    if(w.y>.01){ vec3 o=mix(uPb[6],uPa[6],smoothstep(.2,.85,A.r*.45+B.r*.2+C.r*.35)); o*=.84+.32*F.a; vec2 pc=floor(r1(p)/6.7), pf=fract(r1(p)/6.7); float hp=h21(pc); vec2 pe=min(pf-.1,vec2(.35+.45*hp,.3+.5*h21(pc+5.))-pf)*6.7; float pin=min(pe.x,pe.y); float pt=step(.62,hp)*smoothstep(0.,.03,pin); o*=1.-.2*pt; o*=1.-.35*step(.62,hp)*band(pin,.02); float cr=(1.-smoothstep(.015,.06,A.b))*smoothstep(.35,.6,C.r*.6+B.r*.4); o*=1.-.45*cr; q+=o*w.y; mg+=gf*.12*w.y; mr+=.88*w.y; }
    if(w.z>.01){ vec2 z=vec2(2.4,1.2); vec2 pp=p; pp.x+=1.2*mod(floor(p.y/z.y),2.); vec3 s=slabs(pp,z,.045); vec3 o=mix(uPb[7],uPa[7],.25+.6*s.y); vec2 t=p*5.2; float tr=smoothstep(.12,.3,abs(fract(t.x+t.y)-.5))*0.+.5+.5*sin(t.x*3.14)*sin(t.y*3.14); o*=.9+.2*tr*step(.4,s.z); float ru=smoothstep(.52,.75,A.r*.55+B.r*.35+s.x*.18); o=mix(o,vec3(.16,.075,.035)*(.6+.8*F.a),ru*.7); o*=1.-.55*s.x; vec2 bf=abs(fract(pp/z)-.5)*z; float bo=1.-smoothstep(.03,.06,length(bf-(z*.5-.16))); o*=1.+.35*bo; q+=o*w.z; mg+=(vec2(s.y,s.z)-.5)*.06*w.z; mr+=mix(.5,.9,ru)*w.z; mm+=.6*(1.-ru)*w.z; }
    q=mix(q,q*.42,oil*.75); mr=mix(mr,.5,oil*.6); q*=mix(.8,1.06,smoothstep(.25,.6,cav));
    q=mix(q,uCov.rgb*(.8+.4*F.a),uCov.a*smoothstep(.62,.86,A.r*.55+C.r*.35+B.a*.12+(1.-smoothstep(.55,1.,mt))*.4)*.8);
    float kerb=smoothstep(.5,.56,mt+crumb*.3)*(1.-smoothstep(.62,.68,mt+crumb*.3)); q=mix(q,uPa[5]*1.02*(.85+.3*F.a),kerb*.6*flat_);
    c*=1.-.42*smoothstep(.12,.45,mt)*(1.-man);
    c=mix(c,q,man); g=mix(g,mg,man); rough=mix(rough,mr,man); gM=mm*man; }
  gN=normalize(n0-vec3(g.x,0.,g.y)); gR=rough;
  // rock breaks through on slopes
  float mw=smoothstep(.0,.06,texture2D(tW1,uv).y+texture2D(tW1,uv).z+texture2D(tW1,uv).w), steep=1.-smoothstep(uTer.z-.07,uTer.z+.05,n0.y+(B.r-.5)*.26+(F.a-.5)*.06);
  float wall=mw*(1.-smoothstep(.55,.7,ng.y)); steep*=1.-mw*.0;
  if(steep>.001){ vec3 N; vec3 q=rockFace(P,n0,A,C,N); q*=mix(.72,1.12,smoothstep(.15,.85,cav));
    if(uTer2.x>.5){ float s=smoothstep(.12,.34,N.y-.34+(A.r-.5)*.5+(B.a-.5)*.2); q=mix(q,uPa[3]*(.88+.12*F.a),s*.92); N=normalize(mix(N,n0,s*.7)); }
    if(uTer2.y>.5){ float s=smoothstep(.62,.8,N.y+(B.r-.5)*.3); q=mix(q,uPa[2]*(.8+.2*F.a),s*.55); }
    float k=steep*(1.-wall); c=mix(c,q,k); gN=normalize(mix(gN,N,k)); gR=mix(gR,.9,k); gM*=1.-k; }
  // quay and retaining walls: cast concrete with lifts, joints, rust runs, weed at the waterline
  if(wall>.001){ float u=abs(ng.x)>abs(ng.z)?p.y:p.x; vec4 S=texture2D(tN,vec2(u/3.,P.y/23.)), S2=texture2D(tN,vec2(u,P.y)/5.); vec3 q=mix(uPb[5],uPa[5],.35+.4*S2.r)*.92; float jx=abs(fract(u/2.5)-.5)*2.5; float jl=1.-smoothstep(.015,.05,1.25-jx); q*=1.-.5*jl; float hy=abs(fract(P.y/.85+.1)-.5)*.85; q*=1.-.3*(1.-smoothstep(.01,.04,.425-hy));
    q*=mix(.55,1.05,smoothstep(.25,.6,S.r)); q=mix(q,vec3(.17,.075,.03),smoothstep(.66,.8,S.r*.8+S2.r*.25)*.6); vec3 N=ng;
    if(uWaterY>-50.){ float y=P.y-uWaterY, tide=1.-smoothstep(.22,.42,y+(S2.r-.5)*.5); q=mix(q,vec3(.028,.036,.022)*(.6+.9*S2.a),tide*.92); gR=mix(gR,.45,tide);
      float fx=(fract(u/5.)-.5)*5., fk=step(abs(fx),.2)*step(-.1,y); if(fk>0.&&man+mt>.2){ q=vec3(.022,.022,.024)*(.8+.5*S2.a)*(1.+.5*step(.8,fract(P.y*4.))); vec3 T=abs(ng.x)>abs(ng.z)?vec3(0.,0.,1.):vec3(1.,0.,0.); N=normalize(ng+T*fx*5.); } }
    c=mix(c,q,wall); gN=normalize(mix(gN,N,wall)); gR=mix(gR,.85,wall); gM*=1.-wall; }
  // waterline: wet dark band, below it murk
  if(uWaterY>-50.){ float y=P.y-uWaterY; float wet=(1.-smoothstep(.05,.3,y+(A.r-.5)*.3))*(1.-wall); c*=1.-.5*wet; gR=mix(gR,.42,wet*.8); }
  // wet ground and puddles
  if(uWet>.3){ float por=man*(1.-gM*.5)+(1.-man)*.6; float nn=ws[2]+ws[3]+ws[4]*.7; por*=1.-min(1.,nn/sum)*(1.-man); por*=1.-.35*ws[0]/sum*(1.-man); float lv=A.r*.55+B.r*.16+C.r*.4-cav*.3+.15, th=.80-uWet*.07; float ok=smoothstep(.985,.997,n0.y)*por*step(uWaterY+.12,P.y);
    float near_=smoothstep(th-.13,th,lv)*por; gPud=smoothstep(th,th+.022,lv)*step(.3,ok); c*=1.-uWet*(.2+.28*near_); gR=mix(gR,.5,uWet*(.35+.4*near_)*por); c=mix(c,c*.42,gPud); gR=mix(gR,.07,gPud); vec2 rr=vec2(0.); if(uWet>.9&&gPud>0.) rr=rings(p)*.35; vec2 rp=(texture2D(tG,p/3.+uTime*.03).xy)*.02; gN=normalize(mix(gN,vec3(rr.x+rp.x,1.,rr.y+rp.y),gPud)); }
  return c; }
`;
/** what puddles and wet ground mirror: sky, a lamp glow drawn toward the camera; then the dark beyond the map */
export const TAIL = `if(gPud>0.){ vec3 s=skyRefl(wN,.06); vec3 la=lampMap(wPos-vec3(1.1,0.,1.1),vec3(0.,1.,0.)); float cl=smoothstep(.25,.8,texture2D(tN,wPos.xz/19.+wPos.zx*.01+uTime*.002).r*.7+texture2D(tN,wPos.xz/6.3+.4).r*.3); outgoingLight+=gPud*(mix(vec3(dot(s,vec3(.3,.5,.2))),s,.4)*mix(.05,.2,cl)+uSunC*.012*cl+la*.26); } outgoingLight*=gFade;`;

export const DECK = `${COMMON}
varying vec4 vR,vK; varying vec3 vNw; uniform sampler2D tDig; uniform vec3 uCa,uCb,uAa,uAb,uDa,uDb,uMa,uMb,uRa,uRb; float gA=1.;
float digit(vec2 q,float d){ if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) return 0.; return texture2D(tDig,vec2((d+clamp(q.x,.02,.98))/10.,1.-q.y)).r; }
float number(vec2 q,float n){ q.x+=1.05; float a=floor(n/10.+.01), b=n-a*10.; return digit(q,a)+digit(q-vec2(1.1,0.),b); }
// concrete, asphalt, plates in local coordinates q
vec3 conc(vec2 q,vec2 s,vec4 A,vec4 B,vec4 F,inout vec2 g){ vec3 k=slabs(q,s,.05); vec3 o=mix(uCb,uCa,smoothstep(.05,.95,A.r*.4+k.y*.45+B.r*.15)); o*=.93+.14*F.a; float cr=(1.-smoothstep(.012,.05,A.b))*step(.6,k.z); o*=1.-.45*cr; o*=1.-.55*k.x; g+=(k.yz-.5)*.04; return o; }
vec3 asph(vec4 A,vec4 B,vec4 F){ vec3 o=mix(uAb,uAa,smoothstep(.2,.8,A.r*.6+B.r*.3)); o*=.84+.32*F.a; float cr=(1.-smoothstep(.015,.055,A.b))*smoothstep(.45,.6,B.r); return o*(1.-.4*cr); }
vec3 deckColor(){
  vec2 p=wPos.xz; vec4 A=texture2D(tN,p/11.), B=texture2D(tN,r1(p)/4.3+.3), F=texture2D(tN,r1(p)/2.2), C=texture2D(tN,r2(p)/61.+.1); vec4 Gf=texture2D(tG,r1(p)/4.3+.3); vec2 gf=vec2(Gf.x*.8+Gf.y*.6,-Gf.x*.6+Gf.y*.8), gp=vec2(Gf.z*.8+Gf.w*.6,-Gf.z*.6+Gf.w*.8);
  float u=vR.x, v=vR.y, hw=vR.z, len=vR.w, kind=floor(vK.x+.5), J=vK.y, num=vK.z, sd=vK.w; vec3 c=vec3(0.), n0=normalize(vNw); vec2 g=vec2(0.); float e=hw-abs(u), vv=min(v,len-v); gR=.88; gFade=edgeFade(wPos);
  float wear=smoothstep(.30,.62,B.r*.45+F.a*.3+A.r*.3), dust=0., flat_=1.; vec3 paint=uLine*(.8+.3*F.a);
  if(kind<.5){ // dirt track: two ruts, a grown middle, soft borders
    float x=abs(u+(A.r-.5)*.22), r=min(hw*.52,.42), d=abs(x-r); float rut=1.-smoothstep(.1,.2,d+(B.r-.5)*.08); c=mix(uDb,uDa,smoothstep(.2,.8,A.r*.4+B.r*.4+.12)); c*=.88+.24*F.a; c=mix(c,c*1.14,smoothstep(.3,.7,B.g)*(1.-rut)); float tr=.5+.5*sin(v*26.+sign(u)*2.); c*=1.-rut*(.26+.12*tr); c*=1.+.16*band(d-.2,.02); g+=gf*.35+gp*.12*(1.-rut); gA=smoothstep(0.,.32,e-(B.r-.35)*.55)*smoothstep(0.,1.2,vv-(A.r-.3)*1.2)*(.82+.18*rut); gR=.95; flat_=.35+.65*rut; }
  else if(kind<1.5){ // concrete road
    c=conc(vec2(u+hw,v),vec2(hw,2.2),A,B,F,g); gA=smoothstep(0.,.05,e-(B.r-.4)*.1); c*=mix(.72,1.,smoothstep(.0,.16,e)); c*=1.-.14*(1.-smoothstep(.1,.3,abs(abs(u)-hw*.5))); gR=.85; }
  else if(kind<2.5){ // taxiway
    c=conc(vec2(u+hw,v),vec2(hw,2.6),A,B,F,g)*.86; float no=1.-J; float w=mix(1.,.25,wear); c=mix(c,vec3(.50,.33,.075)*(.8+.3*F.a),max(band(u,.045),0.)*w*.9*no); c=mix(c,vec3(.50,.33,.075),max(band(e-.3,.025),band(e-.44,.025))*w*.7*no); gA=smoothstep(0.,.05,e-(B.r-.4)*.1); c*=1.-.16*(1.-smoothstep(.12,.34,abs(abs(u)-.42))); gR=.85; }
  else if(kind<3.5){ // asphalt road with a gravel shoulder outside hw
    float ce=e+(F.a-.5)*.10+(B.r-.5)*.16, on=smoothstep(0.,.05,ce); vec3 a=asph(A,B,F); vec2 pc=vec2(floor(u/hw+1.),floor(v/7.3+sd*5.)); float hp=h21(pc+sd*17.), pf=fract(v/7.3+sd*5.)*7.3; float pin=min(min(pf-1.,1.4+3.2*fract(hp*9.7)-pf),min(abs(u)-.08,hw-.1-abs(u))); float pt=step(.66,hp); a*=1.-.24*pt*smoothstep(0.,.03,pin); a*=1.-.3*pt*band(pin,.012);
    float wh=1.-smoothstep(.08,.2,abs(abs(abs(u)-hw*.5)-.3)); a*=1.-.17*wh; a*=1.+.05*(1.-wh); float w=mix(.95,.22,wear), no=1.-J; float dl=step(fract(v/2.4),.5); if(hw>.95){ a=mix(a,paint,band(u,.03)*dl*w*no); a=mix(a,paint*.9,band(e-.2,.02)*w*.75*no); }
    vec3 s=mix(uDb,uDa,B.r)*(.75+.5*max(B.g,F.a*.5)); c=mix(s,a,on); c*=1.-.35*(1.-on)*smoothstep(-.14,0.,ce); gA=max(on,smoothstep(-.42,-.1,e-(B.r-.4)*.5)*.85); g+=gf*mix(.35,.08,on); gR=mix(.95,.86,on); dust=(1.-smoothstep(.05,.5,e))*.55+(1.-wh)*.12; flat_=on; }
  else if(kind<4.5){ // runway
    vec3 a=asph(A,B,F)*1.06; float jl=band(fract(v/5.)*5.-.03,.012); a*=1.-.3*jl; a*=1.-.22*band(abs(u)-hw*.5,.012); float t=0.; float vt=v<len*.5?v:len-v, uu=v<len*.5?-u:u; float N=floor(hw/.75), sx=abs(u)/(hw-.35)*N; 
    t=max(t,step(.35,vt)*step(vt,.8)); t=max(t,step(1.3,vt)*step(vt,4.1)*step(sx,N)*(1.-smoothstep(.26,.32,abs(fract(sx)-.5))));
    vec2 q=vec2(uu/1.15,(vt-5.)/1.9); t=max(t,number(q,v<len*.5?num:mod(num+17.,36.)+1.)); t=max(t,step(14.,vt)*step(vt,17.)*step(abs(abs(u)-1.05),.27)); for(int i=0;i<2;i++){ float o=10.5+float(i)*9.5; t=max(t,step(o,vt)*step(vt,o+1.4)*step(abs(abs(abs(u)-1.05)-.16),.06)); }
    t=max(t,step(8.4,vt)*band(u,.06)*step(fract((v-len*.5)/4.2+.28),.56)); t=max(t,band(e-.28,.05)*step(.35,vt)); a=mix(a,paint*1.05,t*mix(.92,.3,wear));
    vec4 S=texture2D(tN,vec2(u/2.6,v/38.)); float ty=smoothstep(3.,8.,vt)*(1.-smoothstep(16.,30.,vt)); a*=1.-.6*ty*smoothstep(.35,.62,S.r+.12*S.a)*smoothstep(1.7,.5,abs(u)); c=a; float ce=e+(F.a-.5)*.08; gA=smoothstep(0.,.05,ce)*smoothstep(0.,.05,vv); c*=mix(.7,1.,smoothstep(0.,.14,e)); g+=gf*.06; gR=.84; }
  else if(kind<5.5){ // spread ballast beside the rails
    c=mix(uRb,uRa,.4+.5*B.r)*(.55+.7*max(B.g,F.a*.6)); gA=smoothstep(0.,.25,e-(B.r-.3)*.4)*.9*(1.-J); g+=gp*.3+gf*.3; gR=.95; }
  else if(kind<19.5){ // slabs under installations. sd = mark 0 none 1 H 2 lines 3 hazard 4 cross 5 grid; u,v centred
    float hd=len, ex=hw-abs(u), ez=hd-abs(v), eb=min(ex,ez); float side=1.-smoothstep(.3,.6,n0.y);
    if(kind<10.5) c=conc(vec2(u+hw,v+hd),vec2(hw,hd)*2./max(vec2(1.),floor(vec2(hw,hd)/1.3+.5)),A,B,F,g); else if(kind<11.5){ c=asph(A,B,F); gR=.86; } else { vec2 z=vec2(1.6,.8); vec3 k=slabs(vec2(u+hw+.8*mod(floor((v+hd)/.8),2.),v+hd),z,.04); c=mix(uMb,uMa,.3+.6*k.y); float ru=smoothstep(.55,.75,A.r*.5+B.r*.42+k.x*.15); vec2 t=p*16.3; c*=.92+.16*sin(t.x)*sin(t.y); c=mix(c,vec3(.15,.07,.033)*(.6+.8*F.a),ru*.6); c*=1.-.5*k.x; gM=.6*(1.-ru); gR=mix(.5,.9,ru); g+=(k.yz-.5)*.06; }
    float w=mix(.95,.3,wear), t=0.; vec3 pc=paint, am=vec3(.52,.31,.06)*(.8+.3*F.a);
    if(sd>.5&&sd<1.5){ float R=min(hw,hd)*.74, r=length(vec2(u,v)); t=band(r-R,.07); t=max(t,step(abs(v),R*.5)*step(abs(abs(u)-R*.3),R*.085)); t=max(t,step(abs(u),R*.3)*step(abs(v),R*.085)); t=max(t,band(eb-.22,.035)); }
    else if(sd>1.5&&sd<2.5){ float m=1.5; t=band(fract((u+hw)/m+.5)*m-m*.5,.025)*step(.35,eb)*step(abs(v),hd*.8); t=max(t,band(eb-.3,.03)); }
    else if(sd>2.5&&sd<3.5){ float b=step(.1,eb)*step(eb,.45); t=b*step(.5,fract((u+v)*1.25)); pc=am; c=mix(c,vec3(.03),b*.75); }
    else if(sd>3.5&&sd<4.5){ float R=min(hw,hd)*.7; t=step(max(abs(u),abs(v)),R)*step(min(abs(u-v),abs(u+v)),.2); t=max(t,band(eb-.25,.035)); pc=mix(paint,vec3(.4,.07,.04),.6); }
    else if(sd>4.5){ float m=1.; t=max(band(fract(u/m)*m-.5,.018),band(fract(v/m)*m-.5,.018))*step(.3,eb)*.6; t=max(t,band(eb-.25,.03)); pc=am; }
    float stain=smoothstep(.5,.85,A.r*.6+B.r*.45); c=mix(c,pc,t*w*(1.-side)); c*=1.-.25*stain; c*=mix(1.25,1.,smoothstep(.03,.09,eb)); c*=1.-.45*side; dust=.35*(1.-smoothstep(.05,.7,eb)); flat_=1.-side; }
  else if(kind<20.5){ c=mix(uRb,uRa,.35+.6*B.r)*(.5+.8*max(B.g,F.a*.6)); g+=gp*.35+gf*.3; gR=.95; float o=1.-smoothstep(.1,.3,abs(u)); c*=1.-.35*o; }
  else if(kind<21.5){ c=mix(vec3(.085,.075,.066),uCb*.75,step(.5,sd))*(.7+.6*F.a)*(.75+.5*num); gR=.92; }
  else { float top=smoothstep(.8,.95,n0.y); c=mix(vec3(.10,.05,.028),vec3(.42,.42,.44),top); gM=mix(.2,.9,top); gR=mix(.9,.3,top); flat_=0.; }
  if(kind<19.5||kind<20.5&&uCov.r>.5) { float dr=smoothstep(.68,.86,A.r*.5+C.r*.32+B.a*.14+dust*.55); c=mix(c,uCov.rgb*(.82+.3*F.a),uCov.a*dr*.86); gR=mix(gR,.95,uCov.a*dr); g+=gf*.15*dr; gM*=1.-dr*uCov.a; }
  if(uWet>.3&&kind<20.5){ float lv=A.r*.55+B.r*.2+C.r*.3, th=.79-uWet*.07; float nr=smoothstep(th-.14,th,lv)*flat_; gPud=smoothstep(th,th+.022,lv)*step(.5,flat_)*step(kind,19.5); c*=1.-uWet*(.2+.25*nr); gR=mix(gR,.46,uWet*(.45+.4*nr)*flat_); c=mix(c,c*.42,gPud); gR=mix(gR,.07,gPud); vec2 rr=vec2(0.); if(uWet>.9&&gPud>0.) rr=rings(p)*.35; g=mix(g,-rr,gPud); }
  gN=normalize(n0-vec3(g.x,0.,g.y)); return c; }
`;
