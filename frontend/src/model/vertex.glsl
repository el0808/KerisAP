#version 300 es
  precision highp float;
  layout(location=0) in vec3 qPos;
  layout(location=1) in vec3 qNormal;
  layout(location=2) in vec4 tint;
  uniform vec4 rot;
  uniform vec2 proj;
  uniform float flip;
  out vec3 localPos;
  out vec3 normalV;
  out vec3 direction;
  flat out vec4 pigment;
  out float zNormal;
  vec3 turn(vec3 p) {
    vec2 xy=vec2(dot(p.xy,rot.xy),dot(p.xy,vec2(-rot.y,rot.x)));
    return vec3(xy.x,xy.y*rot.z-p.z*rot.w,xy.y*rot.w+p.z*rot.z);
  }
  void main(){
   vec3 pos=qPos/512.,normal=qNormal/2047.;
   vec3 t=turn(vec3(pos.xy,(pos.z+.22)*flip-17.22));
   float w=1.-t.z/430.;
   gl_Position=vec4(t.x*proj.x+proj.y*w,-t.y*proj.x,-t.z/145.,w);
   normalV=turn(vec3(normal.xy,normal.z*flip));
   direction=vec3(-t.xy,430.-t.z);
   zNormal=abs(normal.z);
   localPos=pos;
   pigment=tint;
  }
