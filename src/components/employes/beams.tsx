"use client";

import { useEffect, useRef } from "react";

const VERT = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
/* Faisceaux de lumière : les messages arrivent des bords et se rejoignent sur Sofia (hauteur c). */
const FRAG = `precision highp float;
uniform vec2 r;uniform float t;uniform vec2 m;uniform float c;
vec3 ramp(float s){
vec3 a=vec3(.10,.34,1.),b=vec3(.22,.76,1.),w=vec3(1.,.92,.86),d=vec3(1.,.70,.28),e=vec3(1.,.40,.28),f=vec3(1.,.24,.34);
if(s<.22)return mix(a,b,s/.22);
if(s<.36)return mix(b,w,(s-.22)/.14);
if(s<.48)return mix(w,d,(s-.36)/.12);
if(s<.68)return mix(d,e,(s-.48)/.2);
return mix(e,f,(s-.68)/.32);}
vec3 bundle(float y,float u,float hw,float yA,float yB,float W,float ph,float px){
float e=u*u*(3.-2.*u);
float yc=mix(yA,yB,e);
float w=mix(.012,W,pow(u,.75));
if(abs(y-yc)>w*.5+.16)return vec3(0.);
float sl=(yB-yA)*6.*u*(1.-u)/hw;
float k=1./sqrt(1.+sl*sl);
float tw=cos(ph+u*2.3+sin(t*.22+ph)*.5);
vec3 o=vec3(0.);
for(int i=0;i<16;i++){
float s=float(i)/15.;
float off=(s-.5)*w*tw+sin(u*5.+s*4.+t*.5+ph)*.012*u;
float q=abs(y-yc-off)*k;
float pulse=.42+1.25*pow(.5+.5*sin(u*8.+t*1.5+s*23.+ph),9.);
o+=ramp(s)*(smoothstep(px*1.5,0.,q)*.85+exp(-q*130.)*.34+exp(-q*26.)*.05)*pulse;}
return o;}
void main(){
vec2 p=gl_FragCoord.xy/r;float k=r.x/r.y,hw=k*.5,x=(p.x-.5)*k,u=clamp(abs(x)/hw,0.,1.),y=p.y;
float px=1./r.y,g=x<0.?0.:1.,z=clamp(k*.95,.36,1.);
float wide=smoothstep(.45,1.3,k);
float drift=(m.y-.5)*.05*u,near=1.+.7*exp(-pow(distance(vec2(x,y),vec2((m.x-.5)*k,m.y))*3.2,2.));
vec3 o=bundle(y,u,hw,c+.012,mix(c+mix(.13,.09,g),mix(.86,.82,g),wide)+drift,.23*z,mix(.35,2.75,g),px);
o+=bundle(y,u,hw,c-.02,mix(c-mix(.15,.1,g),mix(.14,.33,g),wide)+drift,.2*z,mix(2.3,.2,g),px);
o*=smoothstep(.0,.16,u)*near*mix(.6,1.,wide);
float quiet=exp(-pow(length(vec2(x/(hw*.92),(y-mix(c,1.,.55))/.2)),4.));
o*=1.-quiet*.86;
o+=vec3(.02,.05,.16)*exp(-pow(length(vec2(p.x,(y-.72)*1.6)),2.)*5.);
o+=vec3(.15,.05,.03)*exp(-pow(length(vec2(1.-p.x,(y-.5)*1.5)),2.)*5.);
o+=vec3(.14,.02,.03)*exp(-pow(length(vec2(1.-p.x,(y-.3)*1.6)),2.)*6.);
o*=smoothstep(0.,.14,y);
gl_FragColor=vec4(1.-exp(-o*1.35),1.);}`;

export function Beams() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const host = cv?.parentElement;
    const gl = cv?.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!cv || !host || !gl) return; // les lueurs CSS restent visibles
    const make = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const u = (k: string) => gl.getUniformLocation(prog, k);
    const [ur, ut, um, uc] = [u("r"), u("t"), u("m"), u("c")];
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.4);
    const aim = { x: 0.5, y: 0.5 };
    const pos = { ...aim };
    let pinch = 0.5;
    let raf = 0;
    let last = 0;
    let visible = true;

    const draw = (ms: number) => {
      pos.x += (aim.x - pos.x) * 0.07;
      pos.y += (aim.y - pos.y) * 0.07;
      gl.uniform2f(ur, cv.width, cv.height);
      gl.uniform1f(ut, 8 + ms / 1000);
      gl.uniform2f(um, pos.x, pos.y);
      gl.uniform1f(uc, pinch);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop);
      if (ms - last < 30) return;
      last = ms;
      draw(ms);
    };
    const run = () => {
      cancelAnimationFrame(raf);
      if (!still && visible) raf = requestAnimationFrame(loop);
    };
    const size = new ResizeObserver(() => {
      cv.width = Math.round(host.clientWidth * dpr);
      cv.height = Math.round(host.clientHeight * dpr);
      const arc = host.querySelector<HTMLElement>(".em-arc");
      if (arc) pinch = 1 - (arc.offsetTop + 90) / host.clientHeight;
      gl.viewport(0, 0, cv.width, cv.height);
      draw(performance.now());
      cv.style.opacity = "1";
    });
    size.observe(host);
    const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); });
    seen.observe(host);
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const b = host.getBoundingClientRect();
      aim.x = (e.clientX - b.left) / b.width;
      aim.y = 1 - (e.clientY - b.top) / b.height;
    };
    if (!still) host.addEventListener("pointermove", move);
    run();
    return () => {
      cancelAnimationFrame(raf);
      size.disconnect();
      seen.disconnect();
      host.removeEventListener("pointermove", move);
    };
  }, []);
  return <canvas ref={ref} className="em-beams" aria-hidden />;
}
