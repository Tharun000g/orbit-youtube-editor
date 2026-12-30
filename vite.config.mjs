import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
// Transformers fetches this runtime from its versioned CDN. Skip Vite's unused fallback copy.
export default defineConfig({
 plugins:[react(),{name:'omit-duplicate-ort',enforce:'post',generateBundle(_,bundle){
 for(const name of Object.keys(bundle))if(name.startsWith('assets/ort-wasm-')&&name.endsWith('.wasm'))delete bundle[name]
 }}],
 worker:{format:'es'}
})
