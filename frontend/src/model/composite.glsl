#version 300 es
  precision highp float;
  in vec2 uv;
  uniform sampler2D body,board,pack,optic,details,charge,reflection;
  uniform vec4 plane;
  uniform bool lowCharge;
  uniform float coverage;

  uniform vec4 state,led,shadow;
  uniform vec3 angle;
  out vec4 outColor;
  vec4 over(vec4 a,vec4 b){return b+a*(1.-b.a);}
  vec4 color(vec3 rgb,float a){return vec4(rgb*a,a);}
  // Linear filtering mixes opaque geometry with transparent black.
  // Recover the unassociated color before applying opacity in color().
  vec4 unmask(vec4 v){
   if(coverage<1.&&v.a>0.&&v.a<1.)v.rgb/=v.a;
   return v;
  }
  void main(){
   float glass=state.x,cell=state.y,chip=state.z,level=state.w;
   vec2 sampleUV=(uv-.5)*coverage+.5;
   vec4 shell=unmask(texture(body,sampleUV)),mat=unmask(texture(details,sampleUV));
   vec3 ink=mix(vec3(.21,.23,.24),min(led.rgb+vec3(.08),vec3(1.)),led.a);
   vec3 face=mix(shell.rgb,ink,mat.g);
   // An opaque shell already covers the floor, including on LED-only frames.
   if(glass<=.001&&shell.a==1.){
    outColor=vec4(face,1.);
    return;
   }
   // Inverse perspective intersection with the floor through the PTFE feet.
   vec2 screen=vec2(uv.x-.5,.5-uv.y)/plane.x;
   float y=(screen.y*(1.+17.22*shadow.w/430.)-17.22*shadow.z)/max(.001,shadow.w+screen.y*shadow.z/430.);
   float x=screen.x*(1.-(y*shadow.z-17.22*shadow.w)/430.);
   vec2 p=vec2(dot(vec2(x,y),vec2(plane.y,-plane.z)),dot(vec2(x,y),plane.zy));
   float rad=mix(12.,27.,smoothstep(-48.,35.,p.y));
   vec2 r=abs(p)-vec2(27.0,54.5)+rad;
   float d=min(max(r.x,r.y),0.)+length(max(r,vec2(0.)))-rad;
   float falloff=1.-smoothstep(.37,.50,max(abs(uv.x-.5),abs(uv.y-.5)));
   float contact=exp(-max(d,0.)*.33);
   float occlusion=exp(-max(d,0.)*.073);
   float focus=(1.-.35*glass)*falloff*smoothstep(-.032,.073,shadow.w);
   float fade=1.-smoothstep(.68,.99,shadow.w);
   // Half-size level 0 has the footprint of the original level 1.
   float blur=max(.0,angle.z-3.45+smoothstep(0.,66.,d)*1.94);
   vec4 reflected=textureLod(reflection,sampleUV,blur)*.50;
   vec2 jitter=coverage*vec2(.0014,.0027)*(1.+smoothstep(1.,64.,d));
   reflected+=.25*(textureLod(reflection,sampleUV+jitter,blur)+textureLod(reflection,sampleUV-jitter,blur));
   float strength=plane.w*fade*focus*(1.-.6*glass)*(1.-.7*smoothstep(.16,.50,screen.y*plane.x));
   vec4 base=reflected*strength;
   base=over(base,color(vec3(.008,.010,.016),(.59*contact+.39*occlusion)*focus));
   if(glass>.001){
    vec2 center=sampleUV*2.-.5;
    vec4 b=unmask(texture(board,sampleUV)),c=unmask(texture(pack,center));
    vec4 o=unmask(texture(optic,center)),m=unmask(texture(charge,center));
    // Material IDs are discrete. Do not create a different part at a seam.
    if(coverage<1.)mat.r=texelFetch(details,ivec2(sampleUV*vec2(textureSize(details,0))),0).r;
    float exposed=glass;
    float hot=max(o.a*chip,m.a*cell);
    vec4 softEdge=textureLod(details,sampleUV,angle.z-.88);
    float edge=clamp(1.-softEdge.a,0.,1.);
    float fr=mix(mat.b,softEdge.b/max(.25,softEdge.a),.57);
    float id=floor(mat.r*20.+.5);
    bool rubber=id==3.||id==9.||id==12.;
    float seams=(id==4.||id==5.||id==8.||id==10.||id==11.)?1.:0.;
    vec2 px=1./vec2(textureSize(details,0));
    vec4 neighbors=vec4(texture(details,sampleUV+px*vec2(1.7,0.)).r,texture(details,sampleUV-px*vec2(1.7,0.)).r,
                        texture(details,sampleUV+px*vec2(0.,1.7)).r,texture(details,sampleUV-px*vec2(0.,1.7)).r);
    vec4 dif=abs(neighbors-mat.r);
    float seam=smoothstep(.014,.052,max(max(dif.x,dif.y),max(dif.z,dif.w)));
    float outline=smoothstep(.04,.51,edge);
    float lum=dot(shell.rgb,vec3(.24,.67,.09));
    float glint=smoothstep(.15,.65,lum);
    vec3 core=vec3(.016,.023,.040);
    base=over(base,color(core,exposed*shell.a*.87));
    vec3 circuitry=mix(b.rgb,vec3(.50,.76,.93)*dot(b.rgb,vec3(.24,.67,.09)),.27);
    base=over(base,color(circuitry,.60*exposed*b.a));
    if(m.a>.5){
     float filled=level>=.999?1.:level<=0.?0.:1.-smoothstep(level-.003,level+.003,m.r);
     vec3 tint=lowCharge?vec3(255.,19.,43.):vec3(25.,213.,133.);
     c.rgb=mix((level==0.?vec3(132.,51.,64.):vec3(79.,96.,116.))/255.*m.g*2.+m.b,tint/255.*m.g*1.88+m.b*vec3(.65,.42,.48),filled);
    }
    base=over(base,color(c.rgb,c.a*(.055*glass+.945*cell)));
    float aura=textureLod(optic,center,angle.z+.72).a;
    base=over(base,color(vec3(1.,.035,.11),aura*.67*chip));
    base=over(base,color(o.rgb,o.a*(.10*glass+.90*chip)));
    // The brightest reflections stay on curved edges. Keep the active component legible.
    // Roll off overlapping highlights, preserving reflections on broad surfaces.
    float light=.018+.85*glint+.26*fr+.18*outline+.046*seam;
    float peak=max(0.,light-.48);
    light=min(light,.48)+peak/(1.+3.2*peak);
    vec3 veil=mix(vec3(.024,.030,.044),vec3(.88,.93,1.),light);
    float alpha=.145+.298*glint+.265*fr+.192*outline+seams*.15+.053*seam;
    if(rubber){veil=face*.72;alpha=.73;}
    if(id==4.||id==5.){veil=mix(veil,face,.62);alpha=.67;}
    alpha=clamp(alpha,0.,.90)*(1.-.84*hot);
    base=over(base,color(mix(face,veil,glass),shell.a*mix(1.,alpha,glass)));
   }else{
    base=over(base,color(face,shell.a));
   }
   outColor=base;
  }
