const e=["http://","https://","data:","blob:","/demo/"];function n(t){return t===null?null:t.startsWith("/demo/")?`/CarryPartner/${t.slice(1)}`:e.some(s=>t.startsWith(s))?t:`${t}`}export{n as a};
