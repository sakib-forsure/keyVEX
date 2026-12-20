import { h } from "../dom.js";
import { brand } from "./brand.js";
export function authHero(){
 return h("aside",{class:"auth-hero","aria-hidden":"true"},
  h("div",{class:"auth-hero-brand"},brand({size:"sm",slogan:false})),
  h("img",{class:"auth-locker",src:"/locker.gif",alt:""}),
  h("div",{class:"auth-hero-copy"},
   h("h2",null,"Your passwords,",h("span",null,"locked & yours.")),
   h("p",null,"One vault for every password and API key."),
   h("ul",null,h("li",null,"✓ AES-256 Encryption"),h("li",null,"✓ Zero-Knowledge Architecture"),h("li",null,"✓ End-to-End Secure"))));
}
export function authShell(hero,mobileBrand,card,switchEl){
 return h("main",{class:"screen center auth auth-split"},hero,
  h("div",{class:"auth-panel"},mobileBrand,card,switchEl));
}
