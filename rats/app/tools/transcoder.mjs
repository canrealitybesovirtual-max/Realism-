// Copies three's Basis texture transcoder into the game with one change, so that it runs where pages may not evaluate text as code
// (a content security policy without 'unsafe-eval'): its glue writes a function per exported method as source text; here the same
// function is an ordinary closure. Run again after an update of three:   node tools/transcoder.mjs
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'),
  from = join(app, 'node_modules/three/examples/jsm/libs/basis'),
  to = join(app, 'public/assets/room/basis');

const PLAIN = `function craftInvokerFunction(humanName,argTypes,classType,cppInvokerFunc,cppTargetFunc){
var n=argTypes.length-2;
if(n<0){throwBindingError("argTypes array size mismatch! Must at least get return value and 'this' types!")}
var method=argTypes[1]!==null&&classType!==null,stack=usesDestructorStack(argTypes),returns=argTypes[0].name!=="void";
return createNamedFunction(humanName,function(...args){
if(args.length!==n){throwBindingError("function "+humanName+" called with "+args.length+" arguments, expected "+n)}
var destructors=stack?[]:null,wired=[];
if(method){wired.push(argTypes[1]["toWireType"](destructors,this))}
for(var i=0;i<n;++i){wired.push(argTypes[i+2]["toWireType"](destructors,args[i]))}
var rv=cppInvokerFunc(cppTargetFunc,...wired);
if(stack){runDestructors(destructors)}else{
for(var i=method?1:2,k=0;i<argTypes.length;++i,++k){if(argTypes[i].destructorFunction!==null){argTypes[i].destructorFunction(wired[k])}}
}
if(returns){return argTypes[0]["fromWireType"](rv)}
})}`;

const CALLER = `var __emval_get_method_caller=(argCount,argTypes,kind)=>{
var types=emval_lookupTypes(argCount,argTypes),retType=types.shift();
var name="methodCaller<("+types.map(t=>t.name).join(", ")+") => "+retType.name+">";
return emval_addMethodCaller(createNamedFunction(name,function(obj,func,destructorsRef,args){
var offset=0,list=types.map(t=>{var v=t.readValueFromPointer(args+offset);offset+=t["argPackAdvance"];return v});
var rv=kind===1?new func(...list):kind===0?func.call(obj,...list):func.call(...list);
if(!retType.isVoid){return emval_returnValue(retType,destructorsRef,rv)}
}))};`;

/** Puts `by` in place of everything from `from` up to `until`. */
function swap(src, from, until, by) {
  const a = src.indexOf(from),
    b = src.indexOf(until, a);
  if (a < 0 || b < 0) throw new Error(`the transcoder has changed: ${from} is not where it was`);
  return src.slice(0, a) + by + src.slice(b);
}
let out = readFileSync(join(from, 'basis_transcoder.js'), 'utf8');
out = swap(out, 'function newFunc(', 'var __embind_register_class_constructor', PLAIN);
out = swap(out, 'var __emval_get_method_caller=', 'var __emval_get_module_property', CALLER);
if (/\bnewFunc\(|\bnew Function\b|\beval\(/.test(out)) throw new Error('text is still evaluated as code somewhere');
mkdirSync(to, { recursive: true });
writeFileSync(join(to, 'basis_transcoder.js'), out);
copyFileSync(join(from, 'basis_transcoder.wasm'), join(to, 'basis_transcoder.wasm'));
console.log('transcoder', (out.length / 1024).toFixed(0), 'KB');
