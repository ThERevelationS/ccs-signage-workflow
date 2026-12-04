const fs=require("fs"),c=require("crypto");
const n=3,tag="tx93c2847f",target="base44/functions/estimatorDesignAction/entry.ts";
const parts=[];
for(let i=0;i<n;i++) parts.push(fs.readFileSync(".tx-"+tag+"-"+i,"utf8"));
const b=Buffer.from(parts.join(""),"base64");
fs.writeFileSync(target,b);
for(let i=0;i<n;i++) fs.unlinkSync(".tx-"+tag+"-"+i);
fs.unlinkSync(".tx-"+tag+"-script.cjs");
console.log("written-hash",c.createHash("sha256").update(b).digest("hex").slice(0,16));