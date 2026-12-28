import {strict as assert} from "node:assert"
import {test} from "node:test"
import worker from "./route.mts"
const origin = "https://marketplace.hq.bytedesk.ai"
const repo = "https://github.com/ByteDeskAI/bytedesk-hq-marketplace-public"
test("public catalog and plain text instructions have fixed destinations", () => {
 for (const [path, url] of [["/universal?token=ignored",repo],["/universal/install","https://raw.githubusercontent.com/ByteDeskAI/bytedesk-hq-marketplace-public/main/README.md"]] as const){
 const response=worker.fetch(new Request(origin+path))
 assert.equal(response.status,302)
 assert.equal(response.headers.get("location"),url)
 }
})
test("no root, staff path or write redirection",()=>{
 for(const url of [origin+"/",origin+"/anything","https://hq.bytedesk.ai/universal"])assert.equal(worker.fetch(new Request(url)).status,404)
 assert.equal(worker.fetch(new Request(origin+"/universal",{method:"POST"})).status,405)
})
