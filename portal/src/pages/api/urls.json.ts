import type { APIRoute } from "astro";
import { extractCatalogUrls } from "../../lib/curriculum";

export const GET: APIRoute = () => {
  const urls = extractCatalogUrls();
  return new Response(JSON.stringify({ count: urls.length, urls }, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
    },
  });
};
