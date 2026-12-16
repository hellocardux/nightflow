// Bundle this buildless app into one offline preview. No third-party dependencies.
import {readFileSync,writeFileSync,readdirSync} from "node:fs";
import {extname} from "node:path";
const read=path=>readFileSync(path,"utf8");
const mime={".svg":"image/svg+xml",".png":"image/png",".ttf":"font/ttf",".webp":"image/webp"};
const uri=path=>"data:"+mime[extname(path)]+";base64,"+readFileSync(path).toString("base64");
const css=read("styles.css").replace(/url\("([^"]+)"\)/g,(_,path)=>'url("'+uri(path)+'")');
const roles=Object.fromEntries(readdirSync("assets/roles").filter(n=>n.endsWith(".svg")).map(n=>[n.slice(0,-4),uri("assets/roles/"+n)]));
const withoutImports=src=>src.replace(/^import .*?;$/gm,"");
function bundle(name,path){
  const source=withoutImports(read(path)).replace(/^export \{/m,"return {");
  if(!source.includes("return {"))throw Error("Missing export in "+path);
  return `const ${name}=(()=>{\n${source}\n})();\n`;
}
const code=bundle("E","engine.js")+bundle("DB","storage.js")+bundle("I","i18n.js")+
  "const previewIcons="+JSON.stringify(roles)+";\n"+
  withoutImports(read("app.js")).replace("./icons/icon.svg",uri("icons/icon.svg"))
    .replace('./assets/roles/${id}.svg','${previewIcons[id]}');
new Function(code); // syntax check without executing the application
const notices=["inter","lora"].map(n=>read("assets/fonts/"+n+"-OFL.txt")).join("\n");
const html=read("index.html").replace("<html ",'<html data-preview ')
  .replace(/<link rel="manifest".*?>/,"")
  .replace("./icons/nightflow-192.png",uri("icons/nightflow-192.png"))
  .replace(/<link rel="stylesheet".*?>/,()=>"<style>"+css+"</style>")
  .replace(/<script type="module".*?<\/script>/,()=>'<script>\n"use strict";\n'+code+"\n</script>")
  .replace("</body>",()=>"<!--\n"+notices+"\n-->\n</body>");
writeFileSync(process.argv[2]||"Nightflow-0.5.0.html",html);
