import http from "node:http";
import { parseInvoiceDocument } from "./intelligentParser.mjs";
import { handleInventoryApi } from "./inventoryHandler.mjs";

const PORT = process.env.PORT || 3001;

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
}

function sendJson(res, statusCode, data) {
  setCorsHeaders(res);
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(res);

  // Preflight
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  // Health check
  if (req.method === "GET" && (url.pathname === "/api/health" || url.pathname === "/")) {
    return sendJson(res, 200, {
      status: "ok",
      service: "Guru Pharma GRN Document Parsing Backend",
      version: "1.0.0",
      timestamp: new Date().toISOString(),
    });
  }

  // Parse invoice endpoint
  if (req.method === "POST" && url.pathname === "/api/parse-invoice") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      // Safeguard against gigantic payloads (> 30MB)
      if (body.length > 30 * 1024 * 1024) {
        req.destroy();
      }
    });

    req.on("end", async () => {
      try {
        if (!body) {
          return sendJson(res, 400, { success: false, error: "Empty request body" });
        }

        const payload = JSON.parse(body);
        const {
          fileData,
          fileName,
          mimeType,
          existingMedicines = [],
          existingSuppliers = [],
          apiKey,
        } = payload;

        if (!fileData) {
          return sendJson(res, 400, { success: false, error: "Missing fileData (base64 string expected)" });
        }

        const cleanBase64 = fileData.includes(",") ? fileData.split(",")[1] : fileData;
        const fileBuffer = Buffer.from(cleanBase64, "base64");

        const result = await parseInvoiceDocument({
          fileBuffer,
          fileName: fileName || "invoice.pdf",
          mimeType: mimeType || "application/pdf",
          existingMedicines,
          existingSuppliers,
          apiKey,
        });

        return sendJson(res, 200, result);
      } catch (err) {
        console.error("[Backend Server Error]", err);
        return sendJson(res, 500, {
          success: false,
          error: err.message || "Failed to process document",
        });
      }
    });
    return;
  }

  // Inventory & Narcotic drugs filtering endpoints
  if (url.pathname.startsWith("/api/inventory") || url.pathname.startsWith("/api/medicines")) {
    if (req.method === "GET") {
      const handled = await handleInventoryApi(req, res, url);
      if (handled) return;
    } else if (req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 10 * 1024 * 1024) req.destroy();
      });
      req.on("end", async () => {
        const handled = await handleInventoryApi(req, res, url, body);
        if (!handled) {
          sendJson(res, 404, { success: false, error: `Route not found: ${req.method} ${url.pathname}` });
        }
      });
      return;
    }
  }

  // Not found
  sendJson(res, 404, { success: false, error: `Route not found: ${req.method} ${url.pathname}` });
});

server.listen(PORT, () => {
  console.log(`[GRN Parser Backend] Server running on http://localhost:${PORT}`);
  console.log(`[GRN Parser Backend] Health check: http://localhost:${PORT}/api/health`);
  console.log(`[GRN Parser Backend] Parse endpoint: http://localhost:${PORT}/api/parse-invoice`);
  console.log(`[GRN Parser Backend] Inventory Narcotics: http://localhost:${PORT}/api/inventory?filter=narcotic`);
});
