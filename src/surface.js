// A surface-space maintenance pattern gives the aluminum skin fine seams even on a close inspection.
export function plateSkin(material) {
  material.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec3 panelPoint;varying vec3 side;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\npanelPoint=position;side=normal;',
      )
    s.fragmentShader =
      `
varying vec3 panelPoint;varying vec3 side;
float grit(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float skin(vec3 p, vec3 n){
 vec3 a=abs(n);
 vec2 v=(a.x>max(a.z,a.y))?p.zy:(a.y>a.z?p.xz:p.xy);
 vec2 u=v+vec2(87.27,56.8);
 vec2 unit=vec2(2.85,1.42);
 vec2 id=floor(u/unit);
 vec2 t=mod(u,unit);
 vec2 d=min(t,unit-t);
 float r=grit(id);
 float mask=smoothstep(.025,.05,min(d.x,d.y));
 float seams=.7+.3*mask;
 float grain=.87+.23*grit(floor(v*53.));
 float wear=.88+.16*grit(floor(v*vec2(9.,2.)));
 float brightness= .84+.22*r;
 float hatch=1.;
 if(r>.68){
    vec2 cut=abs(t-vec2(.7,.68));
    float b=max(cut.x-.53,cut.y-.49);
    hatch*=b<0.?(.81+.27*grit(id+91.)) : (b<.047?.32:1.);
    if(r>.84&&cut.x<.37&&cut.y<.14)hatch=.28;
 }
 if(r<.23){
   if(t.x<.19&&d.y>.12&&d.y<.26)hatch=.13;
   if(t.x>1.9&&t.x<2.55&&d.y<.57&&d.y>.3)hatch=.37;
 }
 if(length(d-vec2(.14,.14))<.047)hatch=.21;
 return grain*wear*brightness*seams*hatch;
}
` +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
 float chars=skin(panelPoint,side);
 diffuseColor.rgb*=chars;
 `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
 float edge=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.);
 outgoingLight+=vec3(.21,.34,.54)*edge;
 outgoingLight+=vec3(.13,.15,.19)*max(0.,normal.y-.12)*chars*.45;
 outgoingLight*=.89+.11*chars;
 #include <opaque_fragment>`,
        )
  }
  return material
}

// Horizon occlusion is used only for the saved, high-resolution catalog views.
// Inspect mode goes straight to the display for low input latency.
export const occlusion = `
varying vec2 uvP;
uniform sampler2D beauty;
uniform sampler2D depth;
uniform float width;
uniform float height;
uniform float pixelSize;
float z(vec2 u){return 600./(600.-599.*texture2D(depth,u).r);}
float horizon(vec2 dir, float center){
 vec2 offs=dir/vec2(width,height);
 float m=-1.;
 float base=max(1.45,.14/pixelSize);
 for(int j=0;j<5;j++){
   float ds=base*pow(2.1,float(j));
   float h=center-z(uvP+offs*ds)-.024;
   float offset=ds*pixelSize;
   float t=h/sqrt(h*h+offset*offset);
   t=mix(t,0.,smoothstep(1.3,6.,abs(h)));
   m=max(m,t);
 }
 return m;
}
void main(){
 vec4 rgb=texture2D(beauty,uvP);
 float center=z(uvP);
 float shadow=0.;
 if(center<475.){
   float rnd=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
   for(int i=0;i<8;i++){
     float angle=(float(i)+rnd)*.392699;
     vec2 dir=vec2(cos(angle),sin(angle));
     shadow+=max(0.,horizon(dir,center)+horizon(-dir,center));
   }
 }
 rgb.rgb*=pow(max(0.,1.-shadow*.0625),2.85);
 gl_FragColor=rgb;
 #include <colorspace_fragment>
}`
