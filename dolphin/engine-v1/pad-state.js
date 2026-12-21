// GPL-2.0-or-later. EMU HUB controller state; byte ranges match wasm-dolphin's input.js.
export const NEUTRAL = Object.freeze({mask:0,stickX:128,stickY:128,cStickX:128,cStickY:128,triggerLeft:0,triggerRight:0,analogA:0,analogB:0});
export const BUTTONS=Object.freeze({A:1,B:2,X:4,Y:8,START:16,L:32,R:64,Z:128,D_UP:256,D_DOWN:512,D_LEFT:1024,D_RIGHT:2048,STICK_UP:4096,STICK_DOWN:8192,STICK_LEFT:16384,STICK_RIGHT:32768,C_STICK_UP:65536,C_STICK_DOWN:131072,C_STICK_LEFT:262144,C_STICK_RIGHT:524288});
export const KEYS=Object.freeze({KeyX:"A",KeyZ:"B",KeyV:"X",KeyB:"Y",Enter:"START",KeyQ:"L",KeyE:"R",KeyC:"Z",ArrowUp:"D_UP",ArrowDown:"D_DOWN",ArrowLeft:"D_LEFT",ArrowRight:"D_RIGHT",KeyW:"STICK_UP",KeyS:"STICK_DOWN",KeyA:"STICK_LEFT",KeyD:"STICK_RIGHT",KeyI:"C_STICK_UP",KeyK:"C_STICK_DOWN",KeyJ:"C_STICK_LEFT",KeyL:"C_STICK_RIGHT"});
export const knownKey=code=>Object.hasOwn(KEYS,code);
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
// Circular gate, small deadzone and Y axis inversion match a GC controller.
export function stickFromPoint(x,y,radius){
 if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(radius)||radius<=0)return {x:128,y:128,dx:0,dy:0};
 const nx=x/radius,ny=y/radius,mag=Math.hypot(nx,ny);
 if(mag<=.1)return {x:128,y:128,dx:0,dy:0};
 const gate=clamp(mag,0,1),strength=clamp((gate-.1)/.9,0,1),ux=nx/mag,uy=ny/mag;
 return {x:Math.round(128+ux*strength*96),y:Math.round(128-uy*strength*96),dx:ux*gate,dy:uy*gate};
}
export function mixPadState(nativeState,pressed,sticks={}){
 const out={...NEUTRAL,...nativeState};
 for(const name of pressed)out.mask|=BUTTONS[name]||0;
 // Native keys/gamepad coexist with touch controls. Opposite keyboard
 // directions cancel; active touch sticks take precedence on their axes.
 for(const [left,right,field,source] of [["STICK_LEFT","STICK_RIGHT","stickX","main"],["STICK_DOWN","STICK_UP","stickY","main"],["C_STICK_LEFT","C_STICK_RIGHT","cStickX","c"],["C_STICK_DOWN","C_STICK_UP","cStickY","c"]]){
  const lo=pressed.has(left),hi=pressed.has(right);
  if(lo||hi)out[field]=lo===hi?128:hi?224:32;
  const stick=sticks[source];if(stick){
   out[field]=field.endsWith("X")?stick.x:stick.y;
   // A real analog stick sends position bytes, not competing digital stick bits.
   out.mask&=~(BUTTONS[left]|BUTTONS[right]);
  }
 }
 for(const [key,field] of [["L","triggerLeft"],["R","triggerRight"],["A","analogA"],["B","analogB"]])if(pressed.has(key))out[field]=255;
 out.mask>>>=0;
 return out;
}
export function samePadState(a,b){return !!a&&!!b&&Object.keys(NEUTRAL).every(key=>a[key]===b[key]);}
export function controlsFromSources(...sources){return new Set(sources.flatMap(source=>[...source].map(value=>KEYS[value]||value)));}
