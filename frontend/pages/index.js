// frontend/pages/index.js
import { useMemo, useState } from "react";

/** Helper: ensure numbers are safe for display/CSV */
function safeNumber(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "";
  return Number(n);
}

/** Helper: escape CSV cells */
function csvEscape(value) {
  const s = value === null || value === undefined ? "" : String(value);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

const monthNames = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

export default function Home() {
  const [keyword, setKeyword] = useState("");
  const [results, setResults] = useState([]);     // starts empty, not null
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [openRows, setOpenRows] = useState({});   // track which rows are expanded

  const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:5000";

  const searchKeyword = async () => {
    setError("");
    setLoading(true);
    setResults([]);

    try {
      const res = await fetch(`${backendUrl}/api/keywords`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keyword }),
      });

      const data = await res.json();

      if (!res.ok) {
        // Show backend error message if available
        const msg =
          data?.error ||
          data?.upstream?.status_message ||
          "Something went wrong contacting the backend.";
        setError(msg);
        setResults([]);
      } else {
        // Expecting an array of items
        if (Array.isArray(data)) {
          setResults(data);
        } else {
          setResults([]);
        }
      }
    } catch (e) {
      setError(String(e));
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  /** Sort results by search_volume desc (stable memoized value for rendering) */
  const sorted = useMemo(() => {
    if (!Array.isArray(results)) return [];
    return [...results].sort((a, b) => (b.search_volume || 0) - (a.search_volume || 0));
  }, [results]);

  /** Toggle monthly breakdown for a given index */
  const toggleRow = (idx) => {
    setOpenRows((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  /** Build and download CSV (one row per month) */
  const downloadCSV = () => {
    const rows = [
      ["Keyword", "Year", "Month #", "Month Name", "Search Volume", "CPC (USD)", "Competition"],
    ];

    sorted.forEach((r) => {
      if (Array.isArray(r.monthly_searches) && r.monthly_searches.length > 0) {
        r.monthly_searches.forEach((m) => {
          const monthNum = m.month ?? "";
          rows.push([
            r.keyword ?? "",
            m.year ?? "",
            monthNum,
            monthNum ? monthNames[monthNum - 1] || "" : "",
            safeNumber(m.search_volume),
            safeNumber(r.cpc),
            r.competition ?? "",
          ]);
        });
      } else {
        // If no monthly data, still include a single summary row (optional)
        rows.push([
          r.keyword ?? "",
          "",
          "",
          "",
          safeNumber(r.search_volume),
          safeNumber(r.cpc),
          r.competition ?? "",
        ]);
      }
    });

    const csv = rows.map((r) => r.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `keywords_${keyword || "results"}_monthly.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ padding: 24, maxWidth: 960, margin: "0 auto", fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif" }}>
      <h1 style={{ marginBottom: 8 }}>MyRankTool – Keyword Research</h1>
      <p style={{ marginTop: 0, color: "#666" }}>
        Backend: <code>{backendUrl}</code>
      </p>

      {/* Search bar */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="Enter a keyword (e.g., seo)"
          style={{
            flex: 1,
            padding: "10px 12px",
            border: "1px solid #ddd",
            borderRadius: 8,
            fontSize: 16,
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") searchKeyword();
          }}
        />
        <button
          onClick={searchKeyword}
          disabled={!keyword || loading}
          style={{
            padding: "10px 14px",
            borderRadius: 8,
            border: "1px solid #0f62fe",
            background: loading ? "#9ec0ff" : "#0f62fe",
            color: "white",
            fontSize: 16,
            cursor: loading ? "default" : "pointer",
          }}
        >
          {loading ? "Searching..." : "Search"}
        </button>
        <button
          onClick={downloadCSV}
          disabled={!sorted.length}
          style={{
            padding: "10px 14px",
            borderRadius: 8,
            border: "1px solid #333",
            background: sorted.length ? "white" : "#f3f3f3",
            color: "#333",
            fontSize: 16,
            cursor: sorted.length ? "pointer" : "not-allowed",
          }}
          title={sorted.length ? "Download monthly CSV" : "Run a search first"}
        >
          Download CSV (Monthly)
        </button>
      </div>

      {/* Error message */}
      {error && (
        <div
          style={{
            border: "1px solid #ffb3b3",
            background: "#ffecec",
            color: "#a40000",
            padding: 12,
            borderRadius: 8,
            marginBottom: 16,
            whiteSpace: "pre-wrap",
          }}
        >
          {error}
        </div>
      )}

      {/* No results yet (friendly hint) */}
      {!loading && !error && sorted.length === 0 && (
        <div style={{ color: "#666" }}>
          Try a search above to see keyword metrics.
        </div>
      )}

      {/* Results table */}
      {sorted.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "separate",
              borderSpacing: 0,
              border: "1px solid #eee",
              borderRadius: 8,
              overflow: "hidden",
            }}
          >
            <thead style={{ background: "#fafafa" }}>
              <tr>
                <th style={th}>Keyword</th>
                <th style={th}>Search Volume</th>
                <th style={th}>CPC (USD)</th>
                <th style={th}>Competition</th>
                <th style={th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r, idx) => {
                const isOpen = !!openRows[idx];
                return (
                  <FragmentRow
                    key={`${r.keyword}-${idx}`}
                    r={r}
                    idx={idx}
                    isOpen={isOpen}
                    toggleRow={toggleRow}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Small presentational pieces */
const th = {
  textAlign: "left",
  fontWeight: 600,
  fontSize: 14,
  padding: "12px 10px",
  borderBottom: "1px solid #eee",
};

const td = {
  padding: "10px",
  borderBottom: "1px solid #f2f2f2",
  verticalAlign: "top",
};

/** Row component with an expandable monthly breakdown */
function FragmentRow({ r, idx, isOpen, toggleRow }) {
  return (
    <>
      <tr>
        <td style={td}>
          <div style={{ fontWeight: 600 }}>{r.keyword || ""}</div>
        </td>
        <td style={td}>{safeNumber(r.search_volume)}</td>
        <td style={td}>{safeNumber(r.cpc)}</td>
        <td style={td}>{r.competition || ""}</td>
        <td style={td}>
          <button
            onClick={() => toggleRow(idx)}
            style={{
              padding: "6px 10px",
              borderRadius: 6,
              border: "1px solid #ddd",
              background: "white",
              cursor: "pointer",
            }}
          >
            {isOpen ? "Hide monthly breakdown" : "View monthly breakdown"}
          </button>
        </td>
      </tr>

      {isOpen && (
        <tr>
          <td style={{ ...td, background: "#fcfcfc" }} colSpan={5}>
            {Array.isArray(r.monthly_searches) && r.monthly_searches.length > 0 ? (
              <div style={{ overflowX: "auto" }}>
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "separate",
                    borderSpacing: 0,
                    border: "1px solid #eee",
                    borderRadius: 8,
                    overflow: "hidden",
                  }}
                >
                  <thead style={{ background: "#f9fafb" }}>
                    <tr>
                      <th style={th}>Year</th>
                      <th style={th}>Month #</th>
                      <th style={th}>Month Name</th>
                      <th style={th}>Search Volume</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.monthly_searches.map((m, i) => {
                      const monthNum = m.month ?? "";
                      return (
                        <tr key={i}>
                          <td style={td}>{m.year ?? ""}</td>
                          <td style={td}>{monthNum}</td>
                          <td style={td}>
                            {monthNum ? monthNames[monthNum - 1] || "" : ""}
                          </td>
                          <td style={td}>{safeNumber(m.search_volume)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ color: "#666" }}>No monthly data available for this keyword.</div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
