import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function grnIntelligentParserPlugin(): Plugin {
  return {
    name: "vite-plugin-grn-intelligent-parser",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || "", "http://localhost");

        if (url.pathname === "/api/health" && req.method === "GET") {
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              status: "ok",
              service: "Guru Pharma GRN Document Parsing (Vite Middleware)",
              timestamp: new Date().toISOString(),
            })
          );
          return;
        }

        if (url.pathname === "/api/parse-invoice" && req.method === "POST") {
          let body = "";
          req.on("data", (chunk) => {
            body += chunk;
          });
          req.on("end", async () => {
            try {
              const payload = JSON.parse(body || "{}");
              const { parseInvoiceDocument } = await import("./server/intelligentParser.mjs");
              const {
                fileData,
                fileName,
                mimeType,
                existingMedicines = [],
                existingSuppliers = [],
                apiKey,
              } = payload;

              if (!fileData) {
                res.statusCode = 400;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ success: false, error: "Missing fileData (base64 string required)" }));
                return;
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

              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify(result));
            } catch (err) {
              console.error("[Vite Middleware Parser Error]", err);
              res.statusCode = 500;
              res.setHeader("Content-Type", "application/json");
              res.end(
                JSON.stringify({
                  success: false,
                  error: err instanceof Error ? err.message : "Document parse failed",
                })
              );
            }
          });
          return;
        }

        if (url.pathname.startsWith("/api/inventory") || url.pathname.startsWith("/api/medicines")) {
          try {
            const { handleInventoryApi } = await import("./server/inventoryHandler.mjs");
            if (req.method === "GET") {
              const handled = await handleInventoryApi(req, res, url);
              if (handled) return;
            } else if (req.method === "POST") {
              let body = "";
              req.on("data", (chunk) => {
                body += chunk;
              });
              req.on("end", async () => {
                const handled = await handleInventoryApi(req, res, url, body);
                if (!handled) next();
              });
              return;
            }
          } catch (err) {
            console.error("[Vite Middleware Inventory Error]", err);
          }
        }

        next();
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile(), grnIntelligentParserPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
