#version 300 es
  precision highp float;
  precision highp int;
  in vec3 localPos;
  in vec3 normalV;
  in vec3 direction;
  in float zNormal;
  flat in vec4 pigment;
  uniform highp sampler2D emblemMap;
  uniform int groupId;
  uniform vec3 style;
  uniform vec4 rot;
  uniform float power,flip,finishLevel;
  layout(location=0) out vec4 surface;
  layout(location=1) out vec4 traits;
  float spot(float a,float b,float c){return exp(-a*a-b*b-c*c);}
  float S(float a,float b,float x){return smoothstep(0.,1.,(x-a)/(b-a));}
  float grain(vec3 p){
    uvec3 q=uvec3(ivec3(floor(p*8.2)));
    uint h=(q.x*73856093u)^(q.y*19349663u)^(q.z*83492791u);
    h=(h^(h>>16u))*0x7feb352du;
    return float((h^(h>>15u))&255u)/255.-.5;
  }
  void main(){
   int id=int(pigment.a+.5);
   vec3 P=localPos;
   vec3 n=normalV*inversesqrt(max(.000001,dot(normalV,normalV)));
   if(dot(n,direction)<0.)n=-n;
   float u=n.x,v=n.y,w=n.z;
   float face=min(1.,abs(dot(n,direction)/direction.z));
   float L=.34+.46*zNormal+.32*max(0.,dot(n,vec3(-.50,-.82,.29)))+.13*w;
   float H=0.,noise=2.9,bounce=0.,rim=pow(1.-face,3.);
   traits=vec4(0.);
   float logo=0.;
   if(groupId==0){
    bool top=id==1||id==2;
    bool side=id==7;
    bool cap=id==4||id==5;
    float wd=top||side?1.34:cap?1.04:id==8?.69:1.;
    vec2 uv=n.xy-direction.xy*vec2(.0018,.00155);
    float U=uv.x,V=uv.y,a=U+.4,b=V+.74;
    H=92.*spot((a*.87-b*.48)/(.50*wd),(b*.87+a*.48)/(.16*wd),(w-.53)/(.44*wd))
      +77.*spot((U-.49)/(.235*wd),(V+.59)/(.39*wd),(w-.63)/(.26*wd))
      +18.*spot((U+.20)/.68,(V+.35)/.65,(w-.88)/.56)
      +38.*spot((U-.69)/.39,(V-.375)/.21,(w-.615)/.36)
      +54.*rim+58.*spot((U+.59)/.27,(V+.75)/.16,(w-.27)/.29)
      +31.*spot((U-.66)/.33,(V+.05)/.16,(w-.74)/.255);
    bounce=(31.*rim+30.*spot((U-.18)/.61,(V+.95)/.16,(w-.19)/.32))*S(-10.,21.,P.y)*S(7.,27.,P.z);
    bounce*=id==6?.81:top?.30:side?.58:0.;
    // Ceiling softbox in world space, long axis across the display.
    vec3 ceiling=vec3(0.,-rot.w,rot.z)*flip;
    vec3 incident=normalize(vec3(-.22,-.064,-.11)+ceiling+direction/235.-vec3(0.,0.,430./235.));
    float nl=max(0.,dot(n,incident));
    float spec=max(0.,dot(n,normalize(incident+normalize(direction))));
    float strip=pow(spec,top?10.:15.);
    float lip=pow(spec,43.);
    float high=pow(1.-face,2.25)*S(-.16,.9,dot(n,ceiling));
    L=.50*L+.10+power*(.18+.53*nl);
    H=H*.34+power*(strip*80.+lip*16.+high*87.+22.*nl);
    // Reflections of broad panels, softened according to each moulded part's finish.
    float rough=side?1.62:top?1.30:cap?1.14:id==8?.80:1.;
    float gain=finishLevel*(.48+.8*power)*(flip<0.?.36:1.);
    float keyPanel=spot((a*.87-b*.48)/.49,(b*.87+a*.48)/(.094*rough),(w-.53)/.42);
    float kicker=spot((U-.51)/(.134*rough),(V+.52)/.57,(w-.65)/.29);
    float edgeStrip=spot((U-.68)/.44,(V-.08)/(.085*rough),(w-.72)/.38);
    float skimming=pow(1.-face,2.6)*S(0.,9.,P.z);
    float sheen=pow(spec,84./(rough*rough));
    float coating=top?1.36:side?1.24:id==3?.45:id==12?.32:1.;
    H+=gain*coating*(99.*keyPanel+68.*kicker+42.*edgeStrip+62.*sheen+37.*skimming+H*.22);
    float floorLight=spot((U-.37)/.68,(V-.39)/.215,(w-.77)/.40);
    float shoulder=spot((U-.61)/.27,(V+.65)/.118,(w-.43)/.31);
    H+=gain*S(1.,10.,P.z)*((side?82.:cap?26.:19.)*floorLight+63.*shoulder);
    bounce*=.50;
    if(id==6){
     H*=.84*(.46+.54*S(.6,8.,P.z));L*=.78*(.48+.52*S(.6,8.,P.z));
     float draft=1.-S(-2.,36.,P.y)*(.133*pow(max(0.,P.z/39.),1.44)-.011);
     vec2 st=vec2((P.x/draft-1.22)/.204+64.,(P.y-31.09)/.194);
     st=(st+vec2(4.,4.))/vec2(136.,76.);
     vec2 dx=dFdx(st),dy=dFdy(st);
     if(P.z>17.&&all(greaterThan(st,vec2(0.)))&&all(lessThan(st,vec2(1.)))){
      float mask=0.;
      for(int a=0;a<2;a++)for(int b=0;b<2;b++){
       vec2 xy=st+dx*(float(a)-.5)*.5+dy*(float(b)-.5)*.5;
       mask+=textureGrad(emblemMap,xy,dx*.42,dy*.42).r;
      }
      logo=mask*.25*S(.025,.26,face);
     }
    }
    if(side){
     L*=1.01;H*=.34;noise=10.;
     float fillet=S(-46.,-50.,P.y)*S(14.,11.,P.z);
     L*=1.-.32*fillet;H*=1.-.48*fillet;
     if(P.x< -20.&&P.y> -27.&&P.y<22.){
      float d=P.y-2.,h=P.z-(21.62+(d<0.?.16*d-.00215*d*d:.09*d));
      float ao=S(-2.3,.05,h)*S(-26.,-21.,P.y)*S(21.,16.,P.y)*S(2.,0.,h);
      L*=1.-.34*ao;H*=1.-.44*ao;
     }
     float amb=S(.95,9.,P.z);
     H*=.35+.65*amb;L*=.37+.63*amb;
    }
    if(top){
     float oc=S(9.,4.85,abs(P.x-1.2))*S(-49.,-46.,P.y)*S(-14.,-18.,P.y);
     H*=.45-.2*oc;L*=(.76+.2*S(-59.,-40.,P.y))*(1.-.31*oc);
     noise=9.;
    }
    if(cap){H=H*.89+16.*(1.-face);L*=1.21;noise=13.5;}
    if(id==8){
     float oc=S(-49.,-45.,P.y)*S(-20.,-25.,P.y);
     H*=.62-.43*oc;L*=.72-.55*oc;
    }
    if(id==9){H*=.032;L*=.85;noise=.8;}
    if(id==3){
     float rib=atan(P.z-22.32,P.y+34.56)*40.+(P.x-1.23)*.73;
     L*=.68-.17*cos(rib);H=H*.31+11.*max(0.,sin(rib));
    }
    if(id==10){H*=.89;L*=1.08;}
    if(id==11)H+=18.;
    if(id==12)H*=.48;
    L*=1.-.20*style.y;H*=1.-.20*style.y;
    bool edge=id==8||id==9||id==10||id==3||cap;
    traits=vec4(float(id)/20.,logo,rim,1.);
   }else{
    H=123.*pow(max(0.,dot(n,vec3(-.42,-.44,.794))),38.)+90.*pow(max(0.,dot(n,vec3(.46,-.46,.76))),29.)+68.*pow(1.-min(1.,abs(w)),4.)+42.*pow(max(0.,dot(n,vec3(.68,.22,.699))),19.)+32.*pow(max(0.,dot(n,vec3(-.76,.29,.58))),14.);
    if(id==13)traits=vec4(clamp((16.54-P.y)/32.12,0.,1.),L*.5,H/255.,1.);
    if(groupId==3){
     if(id==14){L*=.76;H*=.10;}
     else if(id==15){L=.42+.6*L;H*=.23;}
    }
   }
   vec3 rgb=pigment.rgb*L+vec3(H,H*1.018,H*1.057)+vec3(bounce*.71,bounce*.86,bounce)+grain(P)*noise;
   if(groupId==0&&(id>=1&&id<=5||id==10)){
    bool thumbFocus=style.z>3.5;
    bool activeKey=abs(style.z-float(id==10?3:id))<.1;
    float strength=thumbFocus?(activeKey ? .94 : ((id==4||id==5) ? .09 : 0.)):(activeKey ? .81 : .36);
    float tintLight=thumbFocus&&activeKey?mix(L,1.,.40):L;
    rgb=mix(rgb,vec3(235.,15.,42.)*tintLight+H,style.x*strength);
   }
   if(flip>0.&&groupId==0){
    float fill=S(.01,.72,-rot.z);
    float sideLight=max(0.,dot(n,normalize(vec3(-.57,-.32,.75))));
    float soft=pow(sideLight,5.);
    rgb+=fill*vec3(.95,.98,1.)*(6.+16.*sideLight+32.*soft+26.*rim);
    if(id==16)rgb+=fill*vec3(158.,157.,151.)*(.72+.28*sideLight);
   }
   if(flip<0.){
    float fresnel=pow(1.-face,2.);
    rgb=rgb*.72+vec3(10.,12.,15.)+vec3(36.,39.,44.)*fresnel*S(0.,6.,P.z);
   }
   surface=vec4(rgb/255.,1.);
  }
