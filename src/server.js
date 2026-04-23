import http from "node:http";
import { redactText } from "./redact.js";

const port = Number(process.env.PORT || 3100);
const host = process.env.HOST || "127.0.0.1";

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(Buffer.from(chunk));
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}

function respond(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(`${JSON.stringify(payload, null, 2)}\n`);
}

async function handler(request, response) {
  const url = new URL(request.url, `http://${request.headers.host}`);

  if (request.method === "GET" && url.pathname === "/api/health") {
    respond(response, 200, { ok: true, name: "redact-gateway" });
    return;
  }

  if (request.method === "POST" && (url.pathname === "/api/analyze" || url.pathname === "/api/redact")) {
    let payload;
    try {
      payload = await readJson(request);
    } catch {
      respond(response, 400, { error: "Invalid JSON payload" });
      return;
    }

    if (!payload.text || typeof payload.text !== "string") {
      respond(response, 400, { error: "text is required" });
      return;
    }

    const result = redactText(payload.text, payload.policy);
    respond(response, 200, result);
    return;
  }

  respond(response, 404, { error: "Not found" });
}

export function createServer() {
  return http.createServer((request, response) => {
    handler(request, response).catch((error) => {
      respond(response, 500, { error: error.message });
    });
  });
}

if (process.argv[1] && process.argv[1].endsWith("server.js")) {
  const server = createServer();
  server.listen(port, host, () => {
    console.log(`Redact Gateway listening at http://${host}:${port}`);
  });
}
