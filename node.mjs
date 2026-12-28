import {readFile} from 'node:fs/promises'
import {createBloodframe} from './web/bloodframe.mjs'
export {createBloodframe}
export async function load(){
  return createBloodframe(await readFile(new URL('./web/bloodframe.wasm',import.meta.url)))
}
