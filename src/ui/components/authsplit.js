import { h } from "../dom.js";
import { brand } from "./brand.js";
export function authHero(){
 return h("aside",{class:"auth-hero","aria-hidden":"true"},
  h("div",{class:"auth-hero-brand"},brand({size:"sm",slogan:false})),
  h("img",{class:"auth-locker",src:"/locker.png",alt:""}),
  h("div",{class:"auth-hero-copy"},
   h("h2",null,"Keep your",h("span",null,"life safe."))));
}
export function authShell(hero,mobileBrand,card,switchEl){
 return h("main",{class:"screen center auth auth-split"},hero,
  h("div",{class:"auth-panel"},mobileBrand,card,switchEl));
}
