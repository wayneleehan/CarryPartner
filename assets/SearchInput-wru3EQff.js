import{c as s,d as n,a as u,p as i,k as d,u as p,g as h,o as m,_ as f}from"./index-Bh1YeUeW.js";/**
 * @license lucide-vue-next v1.0.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const _=s("search",[["path",{d:"m21 21-4.34-4.34",key:"14j7rj"}],["circle",{cx:"11",cy:"11",r:"8",key:"4ej97u"}]]),V=["value","placeholder","aria-label"],b=n({__name:"SearchInput",props:{modelValue:{},placeholder:{default:"搜尋"}},emits:["update:modelValue","submit"],setup(e,{emit:c}){const o=e,a=c;function r(t){a("update:modelValue",t.target.value)}function l(){a("submit",o.modelValue)}return(t,k)=>(m(),u("form",{class:"search",role:"search",onSubmit:i(l,["prevent"])},[d(p(_),{class:"search__icon",size:20,"aria-hidden":"true"}),h("input",{class:"search__input",type:"search",enterkeyhint:"search",autocomplete:"off",value:e.modelValue,placeholder:e.placeholder,"aria-label":e.placeholder,onInput:r},null,40,V)],32))}}),v=f(b,[["__scopeId","data-v-fa88459c"]]);export{v as S};
