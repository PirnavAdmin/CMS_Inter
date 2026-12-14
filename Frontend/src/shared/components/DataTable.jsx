import { useEffect, useMemo, useState } from "react";
import { Plus, Pencil, Trash2, Eye, Printer, FileSpreadsheet, FileText, ChevronDown, Download } from "lucide-react";
import Search3DIcon from "./Search3DIcon.jsx";
import { StatusBadge, SkeletonRow } from "./Ui.jsx";

const DEFAULT_PAGE_SIZE = 10;
const PAGE_SIZE_OPTIONS = [5, 10, 25, 50, 100];

const textValue = (value) => {
  if (value == null) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const escapePrintHtml = (value) => textValue(value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#039;");

const safeFileName = (value) => String(value || "records")
  .trim()
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "") || "records";

export default function DataTable({
  columns = [],
  rows,
  data,
  loading,
  onAdd,
  onEdit,
  onDelete,
  onView,
  onPrint,
  onSearchChange,
  addLabel = "Add New",
  title,
  searchPlaceholder,
  toolbarExtra,
  emptyMessage,
  pageSize = DEFAULT_PAGE_SIZE,
  enableExport = true,
  enablePdfExport = false,
  enableTablePrint = true,
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(Math.max(1, Number(pageSize) || DEFAULT_PAGE_SIZE));
  const [exportOpen, setExportOpen] = useState(false);

  const effectivePageSize = rowsPerPage;
  const safeColumns = useMemo(() => (Array.isArray(columns) ? columns : []), [columns]);
  const hasActions = useMemo(() => Boolean(onView || onPrint || onEdit || onDelete), [onView, onPrint, onEdit, onDelete]);
  const colCount = useMemo(() => safeColumns.length + (hasActions ? 1 : 0), [safeColumns.length, hasActions]);

  const effectiveRows = useMemo(() => {
    if (Array.isArray(rows)) return rows;
    if (Array.isArray(data)) return data;
    return [];
  }, [rows, data]);

  useEffect(() => {
    setPage(1);
  }, [query, effectiveRows.length]);

  useEffect(() => {
    if (!onSearchChange) return undefined;
    const timer = setTimeout(() => onSearchChange(query), 300);
    return () => clearTimeout(timer);
  }, [onSearchChange, query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (onSearchChange || !q) return effectiveRows;
    return effectiveRows.filter((r) =>
      r && typeof r === "object" && Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(q)),
    );
  }, [effectiveRows, query, onSearchChange]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / effectivePageSize));
  const current = Math.min(page, totalPages);
  const pageRows = filtered.slice((current - 1) * effectivePageSize, current * effectivePageSize);

  const exportExcel = async () => {
    const exportColumns = safeColumns.filter((column) => column.exportable !== false);
    const exportData = filtered.map((row) => Object.fromEntries(
      exportColumns.map((column) => [column.label, textValue(row[column.key])]),
    ));
    const XLSX = await import("xlsx");
    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Records");
    XLSX.writeFile(workbook, `${safeFileName(title)}.xlsx`);
    setExportOpen(false);
  };

  const printRows = async () => {
    setExportOpen(false);
    const printableColumns = safeColumns.filter((column) => column.printable !== false);
    const popup = window.open("", "_blank", "width=1100,height=760");
    if (!popup) return;
    popup.document.write("<p style='font-family:sans-serif;padding:24px'>Preparing print document...</p>");
    try {
      const { resolvePdfCollegeBranding, buildPrintBrandingHeaderHtml } = await import("../../utils/pdfBranding.js");
      const branding = await resolvePdfCollegeBranding();
      const brandHeaderHtml = buildPrintBrandingHeaderHtml(branding, {
        documentTitle: title || "Records",
        documentSubtitle: `Generated: ${new Date().toLocaleString()}`,
      });
      popup.document.open();
      popup.document.write(`<!doctype html><html><head><meta charset="UTF-8"><title>${escapePrintHtml(branding.collegeName)} - ${escapePrintHtml(title || "Records")}</title><style>
      @page{size:auto;margin:0}html,body{margin:0;padding:0}body{font-family:"Segoe UI",Arial,sans-serif;color:#0f172a}
      .print-page{padding:12mm}
      table{width:100%;border-collapse:collapse}th,td{padding:9px 10px;border:1px solid #dbe3ea;text-align:left;font-size:12px}
      th{background:#f3f7f8;text-transform:uppercase;letter-spacing:.06em;font-size:10px}tr:nth-child(even) td{background:#fafcfc}
    </style></head><body><main class="print-page">${brandHeaderHtml}<table><thead><tr>${printableColumns.map((column) => `<th>${escapePrintHtml(column.label)}</th>`).join("")}</tr></thead><tbody>${filtered.map((row) => `<tr>${printableColumns.map((column) => `<td>${escapePrintHtml(row[column.key])}</td>`).join("")}</tr>`).join("")}</tbody></table></main><script>window.addEventListener('load',()=>{document.title='${escapePrintHtml(branding.collegeName)} - ${escapePrintHtml(title || "Records")}';window.focus();window.print();});</script></body></html>`);
      popup.document.close();
    } catch (err) {
      popup.close();
      console.error("Failed to prepare branded print view:", err);
    }
  };

  const exportPdf = async () => {
    const exportColumns = safeColumns.filter((column) => column.exportable !== false);
    const [{ default: jsPDF }, { default: autoTable }, { resolvePdfCollegeBranding, renderJsPdfBrandingHeader }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
      import("../../utils/pdfBranding.js"),
    ]);
    const branding = await resolvePdfCollegeBranding();
    const document = new jsPDF({
      orientation: exportColumns.length > 5 ? "landscape" : "portrait",
      unit: "pt",
      format: "a4",
    });
    const exportDate = new Date();
    const { nextY } = renderJsPdfBrandingHeader(document, branding, {
      unit: "pt",
      marginX: 28,
      topY: 22,
      documentTitle: title || "Records",
      documentSubtitle: `Exported ${exportDate.toLocaleString()}`,
    });
    autoTable(document, {
      startY: nextY + 4,
      head: [exportColumns.map((column) => column.label)],
      body: filtered.map((row) => exportColumns.map((column) => textValue(row[column.key]))),
      styles: { fontSize: 8, cellPadding: 5, textColor: [28, 36, 22] },
      headStyles: { fillColor: [111, 132, 0], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [247, 248, 239] },
      margin: { left: 28, right: 28 },
    });
    document.save(`${safeFileName(title)}-${exportDate.toISOString().slice(0, 10)}.pdf`);
    setExportOpen(false);
  };

  return (
    <div className="cms-card">
      <div className="cms-toolbar">
        <div className="cms-search">
          <Search3DIcon size={16} />
          <input
            value={query}
            placeholder={searchPlaceholder || `Search ${title || "records"}...`}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="cms-toolbar-right">
          {toolbarExtra}
          {enableExport ? (
            <div
              className="cms-export-control"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setExportOpen(false);
              }}
            >
              <button
                type="button"
                className="cms-btn cms-btn-ghost"
                aria-haspopup="menu"
                aria-expanded={exportOpen}
                onClick={() => setExportOpen((open) => !open)}
              >
                <Download size={15} /> Export <ChevronDown size={14} />
              </button>
              {exportOpen ? (
                <div className="cms-export-menu" role="menu">
                  <button type="button" role="menuitem" onClick={exportExcel}>
                    <FileSpreadsheet size={15} /> Export Excel
                  </button>
                  {enablePdfExport ? (
                    <button type="button" role="menuitem" onClick={exportPdf}>
                      <FileText size={15} /> Export PDF
                    </button>
                  ) : null}
                  {enableTablePrint ? (
                    <button type="button" role="menuitem" onClick={printRows}>
                      <Printer size={15} /> Print table
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
          {onAdd ? (
            <button className="cms-btn cms-btn-primary" onClick={onAdd}>
              <Plus size={16} /> {addLabel}
            </button>
          ) : null}
        </div>
      </div>

      <div className="cms-table-wrap">
        <table className="cms-table">
          <thead>
            <tr>
              {safeColumns.map((c, i) => (
                <th key={c.key || c.label || i}>{c.label}</th>
              ))}
              {hasActions ? <th className="cms-actions-heading">Actions</th> : null}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: effectivePageSize }, (_, index) => <SkeletonRow key={index} columns={colCount} />)
            ) : pageRows.length === 0 ? (
              <tr>
                <td colSpan={colCount}>
                  <div className="cms-empty">{emptyMessage || "No records found for your search."}</div>
                </td>
              </tr>
            ) : (
              pageRows.map((row, rIdx) => (
                <tr key={row?.id || row?.key || `row-${rIdx}`}>
                  {safeColumns.map((c, cIdx) => (
                    <td key={c.key || c.label || cIdx} className={c.strong ? "cms-strong" : ""}>
                      {c.badge ? (
                        <StatusBadge value={row?.[c.key]} />
                      ) : c.render ? (
                        (() => {
                          try {
                            return c.render(row || {}, rIdx);
                          } catch (err) {
                            console.warn("DataTable cell render failed:", err);
                            return String(row?.[c.key] ?? "—");
                          }
                        })()
                      ) : (
                        String(row?.[c.key] ?? "—")
                      )}
                    </td>
                  ))}
                  {hasActions ? (
                    <td>
                      <div className="cms-actions">
                        {onView ? (
                          <button className="cms-action-btn view" title="View" aria-label="View record" onClick={() => onView(row)}>
                            <Eye size={15} />
                          </button>
                        ) : null}
                        {onPrint ? (
                          <button className="cms-action-btn print" title="Print" aria-label="Print record" onClick={() => onPrint(row)}>
                            <Printer size={15} />
                          </button>
                        ) : null}
                        {onEdit ? (
                          <button className="cms-action-btn edit" title="Edit" aria-label="Edit record" onClick={() => onEdit(row)}>
                            <Pencil size={15} />
                          </button>
                        ) : null}
                        {onDelete ? (
                          <button className="cms-action-btn danger" title="Delete" aria-label="Delete record" onClick={() => onDelete(row)}>
                            <Trash2 size={15} />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="cms-pagination">
        <span className="cms-page-info">
          Showing {filtered.length === 0 ? 0 : (current - 1) * effectivePageSize + 1}-
          {Math.min(current * effectivePageSize, filtered.length)} of {filtered.length} records
        </span>
        <label className="cms-page-size-label">
          Per page:
          <select
            className="cms-page-size-select"
            value={effectivePageSize}
            onChange={(event) => {
              setRowsPerPage(Number(event.target.value));
              setPage(1);
            }}
            aria-label="Rows per page"
          >
            {[...new Set([...PAGE_SIZE_OPTIONS, effectivePageSize])].sort((a, b) => a - b).map((size) => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
        </label>
        <button className="cms-page-btn" disabled={current === 1} onClick={() => setPage(current - 1)}>
          Previous
        </button>
        <span className="cms-page-count" aria-live="polite">{current} / {totalPages}</span>
        <button className="cms-page-btn" disabled={current === totalPages} onClick={() => setPage(current + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}
