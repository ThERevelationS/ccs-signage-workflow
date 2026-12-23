import docs from "./docs.json";
const wait=(ms)=>new Promise((r)=>setTimeout(r,ms));
const press=async(text)=>{for(let i=0;i<40;i+=1){const b=[...document.querySelectorAll("button")].find((one)=>one.textContent.includes(text)&&one.offsetParent);if(b){b.click();await wait(500);return;}await wait(150);}throw new Error("no button "+text);};
export const DOC_ANSWERS=Object.fromEntries(Object.entries(docs).filter(([k])=>k!=="portal").map(([k,v])=>[k,()=>v]));
export const DOC_RUNS={docs:async()=>{},docsList:async()=>{await press("Installation");},docsTemplate:async()=>{await press("Templates");await press("Installation");await press("Is anything already damaged");},docsGallery:async()=>{await press("Your finished sign");}};
