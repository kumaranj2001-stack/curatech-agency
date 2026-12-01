import type { Medicine } from "../store/types";

export interface NarcoticFetchResult {
  medicines: Medicine[];
  count: number;
  source: "backend_api" | "local_fallback";
}

/**
 * Checks if a medicine item is categorized as a narcotic or controlled substance.
 */
export function isNarcoticOrControlled(medicine: Partial<Medicine>): boolean {
  if (!medicine) return false;
  if (medicine.narcotic === true) return true;
  const text = `${medicine.name || ""} ${medicine.pack || ""} ${medicine.company || ""} ${medicine.supplier || ""}`.toLowerCase();
  return /(?:narcotic|controlled|schedule\s*[hx]|sch\s*[hx]|psychotropic|ndps|opioid|morphine|codeine|fentanyl|buprenorphine|methadone|tramadol|diazepam|lorazepam|alprazolam|clonazepam|nitrazepam|chlordiazepoxide|zolpidem|phenobarbital|pentazocine|ketamine)/i.test(
    text
  );
}

/**
 * Fetches narcotic & controlled substances from the backend API.
 * Queries candidate backend endpoints (Vite middleware / Node backend server),
 * falling back gracefully to local client-side evaluation if the network or backend is unavailable.
 */
export async function fetchNarcoticDrugsFromBackend(
  localMedicines: Medicine[],
  branchId?: string,
  searchQuery?: string
): Promise<NarcoticFetchResult> {
  const queryParam = searchQuery ? `&q=${encodeURIComponent(searchQuery)}` : "";
  const branchParam = branchId ? `&branchId=${encodeURIComponent(branchId)}` : "";

  const candidateEndpoints: Array<{ url: string; method: "GET" | "POST" }> = [
    { url: "/api/inventory/filter", method: "POST" },
    { url: "http://localhost:3001/api/inventory/filter", method: "POST" },
    { url: `/api/inventory?filter=narcotic${branchParam}${queryParam}`, method: "GET" },
    { url: `http://localhost:3001/api/inventory?filter=narcotic${branchParam}${queryParam}`, method: "GET" },
    { url: `/api/medicines?filter=narcotic${branchParam}${queryParam}`, method: "GET" },
  ];

  for (const ep of candidateEndpoints) {
    try {
      const res = await fetch(ep.url, {
        method: ep.method,
        headers: { "Content-Type": "application/json" },
        body:
          ep.method === "POST"
            ? JSON.stringify({
                filter: "narcotic",
                medicines: localMedicines,
                branchId,
                q: searchQuery,
              })
            : undefined,
      });

      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.medicines)) {
          return {
            medicines: json.medicines,
            count: json.count ?? json.medicines.length,
            source: "backend_api",
          };
        }
      }
    } catch {
      // Continue to next endpoint candidate
    }
  }

  // Resilient fallback to client-side filtering if backend is unreachable
  const filtered = localMedicines.filter((m) => {
    if (!isNarcoticOrControlled(m)) return false;
    if (branchId && m.branchId && m.branchId !== branchId) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const match = `${m.name || ""} ${m.batch || ""} ${m.company || ""} ${m.pack || ""} ${m.hsn || ""}`.toLowerCase();
      if (!match.includes(q)) return false;
    }
    return true;
  });

  return {
    medicines: filtered,
    count: filtered.length,
    source: "local_fallback",
  };
}
