const fs=require("fs"),c=require("crypto");
const n=1,tag="tx597410de",target="scripts/test-job-intake-browser.mjs",expected="dd67a097486b19d46db29f898f87fd79638a921df310001f42ee31b9d704801a";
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