const DEFAULT_SUPABASE_URL = "https://doacmjtzpdjeynnpsfxk.supabase.co";
const DEFAULT_SUPABASE_KEY = "sb_publishable_Gfc3LUpvyT0SWqQqAf0e8w_J_P2vKXg";

/**
 * Common regex pattern for narcotic, controlled, Schedule H/X, and psychotropic drugs.
 */
const CONTROLLED_SUBSTANCE_PATTERN =
  /(?:narcotic|controlled|schedule\s*[hx]|sch\s*[hx]|psychotropic|ndps|opioid|morphine|codeine|fentanyl|buprenorphine|methadone|tramadol|diazepam|lorazepam|alprazolam|clonazepam|nitrazepam|chlordiazepoxide|zolpidem|phenobarbital|pentazocine|ketamine|pethidine|oxycodone|hydrocodone)/i;

/**
 * Determines if a medicine item is categorized as a narcotic or controlled substance.
 */
export function isNarcoticOrControlled(medicine) {
  if (!medicine || typeof medicine !== "object") return false;

  // 1. Explicit boolean or truthy narcotic flag
  if (medicine.narcotic === true || medicine.narcotic === "true" || medicine.narcotic === 1) {
    return true;
  }

  // 2. Controlled substance or Schedule H/X fields
  if (
    medicine.isControlled === true ||
    medicine.controlled === true ||
    medicine.schedule === "X" ||
    medicine.schedule === "H"
  ) {
    return true;
  }

  // 3. Name, pack, company, or category description match
  const searchCorpus = `${medicine.name || ""} ${medicine.pack || ""} ${medicine.company || ""} ${medicine.category || ""} ${medicine.hsn || ""}`.toLowerCase();
  return CONTROLLED_SUBSTANCE_PATTERN.test(searchCorpus);
}

/**
 * Filters an array of medicines for narcotic / controlled substances and optional text search query.
 */
export function filterNarcoticMedicines(medicines, query = "", branchId = "") {
  if (!Array.isArray(medicines)) return [];

  const q = String(query || "").trim().toLowerCase();

  return medicines.filter((m) => {
    if (!isNarcoticOrControlled(m)) return false;

    if (branchId && m.branchId && m.branchId !== branchId) return false;

    if (q) {
      const matchText = `${m.name || ""} ${m.batch || ""} ${m.company || ""} ${m.pack || ""} ${m.hsn || ""}`.toLowerCase();
      if (!matchText.includes(q)) return false;
    }

    return true;
  });
}

/**
 * Fetches medicines directly from the Supabase persistent store.
 */
export async function fetchMedicinesFromSupabase({ url, key } = {}) {
  const supabaseUrl = url || process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const supabaseKey = key || process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_KEY;

  if (!supabaseUrl || !supabaseKey) return [];

  try {
    const endpoint = `${supabaseUrl}/rest/v1/agency_sync?id=eq.gp_medicines&select=data`;
    const res = await fetch(endpoint, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
    });

    if (!res.ok) {
      console.warn(`[Inventory Backend] Supabase query failed (${res.status}): ${res.statusText}`);
      return [];
    }

    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0 && Array.isArray(rows[0]?.data)) {
      return rows[0].data;
    }
    return [];
  } catch (err) {
    console.error("[Inventory Backend] Failed to fetch medicines from Supabase:", err);
    return [];
  }
}

/**
 * Handles incoming inventory API HTTP requests.
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 * @param {URL} url
 * @param {string} [body]
 */
export async function handleInventoryApi(req, res, url, body = "") {
  const pathname = url.pathname.replace(/\/+$/, "");

  // Supported endpoints:
  // GET /api/inventory, GET /api/inventory/narcotics, GET /api/medicines, GET /api/medicines/narcotics
  // POST /api/inventory/filter
  const isInventoryGet =
    req.method === "GET" &&
    (pathname === "/api/inventory" ||
      pathname === "/api/inventory/narcotics" ||
      pathname === "/api/medicines" ||
      pathname === "/api/medicines/narcotics");

  const isFilterPost =
    req.method === "POST" &&
    (pathname === "/api/inventory/filter" ||
      pathname === "/api/inventory" ||
      pathname === "/api/medicines");

  if (!isInventoryGet && !isFilterPost) {
    return false; // Not handled by inventory handler
  }

  let filter = url.searchParams.get("filter") || "";
  let q = url.searchParams.get("q") || "";
  let branchId = url.searchParams.get("branchId") || "";
  let clientMedicines = null;

  if (pathname.includes("narcotics")) {
    filter = "narcotic";
  }

  if (req.method === "POST" && body) {
    try {
      const payload = JSON.parse(body);
      if (payload.filter) filter = payload.filter;
      if (payload.q !== undefined) q = payload.q;
      if (payload.branchId !== undefined) branchId = payload.branchId;
      if (Array.isArray(payload.medicines)) clientMedicines = payload.medicines;
    } catch {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ success: false, error: "Invalid JSON body" }));
      return true;
    }
  }

  try {
    let sourceMedicines = clientMedicines;
    let dataSource = "client_payload";

    if (!sourceMedicines) {
      sourceMedicines = await fetchMedicinesFromSupabase();
      dataSource = "supabase_database";
    }

    if (filter === "narcotic") {
      const narcotics = filterNarcoticMedicines(sourceMedicines, q, branchId);
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          success: true,
          filter: "narcotic",
          count: narcotics.length,
          totalStock: narcotics.reduce((sum, m) => sum + (Number(m.stock) || 0), 0),
          medicines: narcotics,
          source: dataSource,
          timestamp: new Date().toISOString(),
        })
      );
      return true;
    }

    // Default: return all medicines (with narcotic count metadata)
    const allNarcotics = filterNarcoticMedicines(sourceMedicines, "", branchId);
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        success: true,
        filter: filter || "all",
        count: sourceMedicines.length,
        narcoticsCount: allNarcotics.length,
        medicines: sourceMedicines,
        source: dataSource,
        timestamp: new Date().toISOString(),
      })
    );
    return true;
  } catch (err) {
    console.error("[Inventory Backend Error]", err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        success: false,
        error: err instanceof Error ? err.message : "Failed to process inventory request",
      })
    );
    return true;
  }
}
