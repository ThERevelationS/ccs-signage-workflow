const fs=require("fs"),c=require("crypto");
const n=7,tag="txe514caaf",target="src/pages/FoundationEstimator.jsx",expected="cc48751c3c13e270c5c105af35bbd997103bb6bfcb8cab194847f0f2c2b893d3";
const parts=[];
for(let i=0;i<n;i++) parts.push(fs.readFileSync(".tx-"+tag+"-"+i,"utf8"));
const b=Buffer.from(parts.join(""),"base64");
const sha=b=>c.createHash("sha256").update(b).digest("hex");
const actual=fs.existsSync(target)?sha(fs.readFileSync(target)):null;
let written;
if(expected!==undefined && actual!==expected) console.error("baseline mismatch",target,actual);
else { fs.mkdirSync(require("path").dirname(target),{recursive:true}); fs.writeFileSync(target,b); written=sha(fs.readFileSync(target)); }
for(let i=0;i<n;i++) fs.unlinkSync(".tx-"+tag+"-"+i);
fs.unlinkSync(".tx-"+tag+"-script.cjs");
if(!written) process.exit(1); console.log("written-hash",written.slice(0,16));