const fs=require("fs"),c=require("crypto");
const n=18,tag="tx349a8b84",target="ESTIMATOR_MASTERPLAN.md",expected="974a5f1beed61336ee8eb7c6672012b31eae473359da4bbc462b451fefb46e6a";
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