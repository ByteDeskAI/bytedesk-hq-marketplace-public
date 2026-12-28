const catalog = "https://github.com/ByteDeskAI/bytedesk-hq-marketplace-public"
const guide = "https://raw.githubusercontent.com/ByteDeskAI/bytedesk-hq-marketplace-public/main/README.md"
interface MarketplaceRoute {
  fetch(request: Request): Response
}
const route: MarketplaceRoute = {
  fetch(request: Request): Response {
    const url = new URL(request.url)
    if (url.host !== "marketplace.hq.bytedesk.ai") return new Response(null, {status:404})
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, {status:405, headers:{Allow:"GET, HEAD"}})
    }
    const target = url.pathname === "/universal" ? catalog :
      url.pathname === "/universal/install" ? guide : null
    if (!target) return new Response(null, {status:404})
    return new Response(null, {status:302, headers:{
      Location:target, "Cache-Control":"no-store", "Referrer-Policy":"no-referrer"
    }})
  }
}
export default route
