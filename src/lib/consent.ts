/// <reference lib="dom" />
// Consent for the one optional thing on this site: the host's visitor statistics.
//
// The host (Lovable) puts its own script into every page and we cannot remove it. Since December
// 2026 that is /__l5e/events.<hash>.js: it posts page views, clicks, errors and loading times to
// /__l5e/trackevents, keeps no cookie, and can load a screen recorder from /__l5e/rrweb-record.js
// that uploads to /__l5e/replay. Its addresses can be moved with data-track-url, data-replay-url
// and data-replay-script-url on its script tag. Before that it was /~flock.js, which posted to
// /~api/analytics and kept a session-id cookie; the gate still knows that one too.
//
// GATE_SCRIPT runs first, inline in <head>, and holds this at the network:
//  - statistics go out only after "Accept all", and stop at once after "Just the essentials";
//  - the screen recorder and the session-id cookie are refused always, whatever the choice.
// The choice is stored in localStorage, which is strictly necessary to remember it (§ 25 (2) TDDDG).
// If the host changes its script again this gate can go blind: after every publish, check in a
// fresh browser that nothing is posted before a choice.
// The consentGate plugin in vite.config.ts puts GATE_SCRIPT into <head> at build time.
// Same mechanism as teachitonce.com (MichaelZelbel/teach-it-once, src/lib/consent.ts).

export const CONSENT_KEY = "menerio-consent";
export const CONSENT_EVENT = "menerio-consent-open";
export type Consent = "all" | "essential";

export const GATE_SCRIPT = `(function(){
var w=window,D=document,K=${JSON.stringify(CONSENT_KEY)};
function ok(){try{return localStorage.getItem(K)==="all"}catch(e){return false}}
function at(u){if(u==null||u==="")return "";try{var x=new URL(String(u),location.href);return x.origin+x.pathname}catch(e){return String(u)}}
function kind(u){var p=at(u);if(!p)return 0;
if(/\\/__l5e\\/(replay|rrweb)/.test(p))return 2;
var c=/\\/__l5e\\/|\\/~api\\/analytics/.test(p)?1:0,t=D.querySelectorAll("script[data-track-url],script[data-replay-url],script[data-replay-script-url]");
function is(e,n){var v=at(e.getAttribute(n));return v!==""&&v===p}
for(var i=0;i<t.length;i++){if(is(t[i],"data-replay-url")||is(t[i],"data-replay-script-url"))return 2;if(is(t[i],"data-track-url"))c=1}
return c}
function shut(u){var k=kind(u);return k===2||(k===1&&!ok())}
try{var L=w.dataLayer=w.dataLayer||[];
L.push(["consent","default",{analytics_storage:ok()?"granted":"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"}])}catch(e){}
try{var d=Object.getOwnPropertyDescriptor(Document.prototype,"cookie");
Object.defineProperty(D,"cookie",{configurable:true,
get:function(){return d.get.call(D)},
set:function(v){v=String(v);if(/^\\s*session-id=/.test(v)&&!/max-age=0/i.test(v))return;d.set.call(D,v)}})}catch(e){}
try{var X=XMLHttpRequest.prototype,o=X.open,s=X.send;
X.open=function(m,u){this.__statUrl=u;return o.apply(this,arguments)};
X.send=function(){if(shut(this.__statUrl))return;return s.apply(this,arguments)}}catch(e){}
if(w.fetch){var f=w.fetch;w.fetch=function(i){var u=i&&typeof i==="object"&&typeof i.url==="string"?i.url:i;
if(shut(u))return Promise.resolve(new Response(null,{status:kind(u)===2?403:204}));
return f.apply(this,arguments)}}
var N=navigator;if(N.sendBeacon){var b=N.sendBeacon;N.sendBeacon=function(u){if(shut(u))return true;return b.apply(N,arguments)}}
try{var S=HTMLScriptElement.prototype,q=Object.getOwnPropertyDescriptor(S,"src"),a=S.setAttribute;
Object.defineProperty(S,"src",{configurable:true,enumerable:true,get:q.get,set:function(v){if(kind(v)===2)return;q.set.call(this,v)}});
S.setAttribute=function(n,v){if(String(n).toLowerCase()==="src"&&kind(v)===2)return;return a.apply(this,arguments)}}catch(e){}
})();`;

export function readConsent(): Consent | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "all" || v === "essential" ? v : null;
  } catch {
    return null;
  }
}

export function saveConsent(choice: Consent) {
  try {
    localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // storage blocked: the banner simply asks again next time
  }
  // the host's script reads its permission here, so a new choice works without a reload
  (window as unknown as { dataLayer?: unknown[] }).dataLayer?.push([
    "consent",
    "update",
    { analytics_storage: choice === "all" ? "granted" : "denied" },
  ]);
  if (choice === "essential") {
    // withdrawing is as easy as agreeing: delete an old statistics cookie at once
    document.cookie = "session-id=; Max-Age=0; path=/; secure";
  }
}

export function openConsentSettings() {
  window.dispatchEvent(new Event(CONSENT_EVENT));
}
