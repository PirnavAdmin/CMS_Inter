import apiClient from "../api/apiClient.js";
import { apiEndpoints } from "../api/apiEndpoints.js";
import { env } from "../config/env.js";
import { getAuthToken, getAuthUser } from "../modules/auth/authStorage.js";

const inFlightBrandingRequests = new Map();

export const escapeBrandingHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export const resolveBrandingLogoUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:") || /^https?:\/\//i.test(trimmed)) return trimmed;

  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed.replace(/^\.?\//, "")}`;
  if (env.useDevProxy) {
    return normalizedPath;
  }

  const base = String(env.apiBaseUrl || "").replace(/\/+$/, "");
  return base ? `${base}${normalizedPath}` : normalizedPath;
};

const rasterizeImageSource = (src) =>
  new Promise((resolve) => {
    if (!src || typeof window === "undefined" || typeof Image === "undefined") {
      resolve(null);
      return;
    }

    const img = new Image();
    if (!src.startsWith("data:") && !src.startsWith("blob:")) {
      img.crossOrigin = "anonymous";
    }

    const timer = window.setTimeout(() => resolve(null), 4000);

    img.onload = () => {
      window.clearTimeout(timer);
      const naturalW = img.naturalWidth || img.width || 0;
      const naturalH = img.naturalHeight || img.height || 0;
      if (!naturalW || !naturalH) {
        resolve(null);
        return;
      }

      try {
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
        const targetW = Math.max(1, Math.round(naturalW * scale));
        const targetH = Math.max(1, Math.round(naturalH * scale));
        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const pngDataUrl = canvas.toDataURL("image/png");
        resolve({
          pngDataUrl,
          width: naturalW,
          height: naturalH,
        });
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };

    img.src = src;
  });

export const loadPdfLogoAsset = async (logoDataUriOrUrl) => {
  if (!logoDataUriOrUrl || typeof logoDataUriOrUrl !== "string") {
    return null;
  }

  const trimmed = logoDataUriOrUrl.trim();
  if (!trimmed) return null;

  // Prefer data URI first (no CORS taint)
  if (trimmed.startsWith("data:image/")) {
    const raster = await rasterizeImageSource(trimmed);
    if (!raster) return null;
    return {
      displaySrc: trimmed,
      pngDataUrl: raster.pngDataUrl,
      width: raster.width,
      height: raster.height,
    };
  }

  const resolvedUrl = resolveBrandingLogoUrl(trimmed);
  if (!resolvedUrl) return null;

  try {
    const resp = await fetch(resolvedUrl, { credentials: "include" });
    if (resp.ok) {
      const contentType = resp.headers.get("content-type") || "";
      if (!contentType || contentType.toLowerCase().startsWith("image/")) {
        const blob = await resp.blob();
        const objectUrl = URL.createObjectURL(blob);
        try {
          const raster = await rasterizeImageSource(objectUrl);
          if (raster) {
            return {
              displaySrc: raster.pngDataUrl,
              pngDataUrl: raster.pngDataUrl,
              width: raster.width,
              height: raster.height,
            };
          }
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      }
    }
  } catch {
    // Fall through cleanly to null if unreachable or CORS-blocked
  }

  const directRaster = await rasterizeImageSource(resolvedUrl);
  if (!directRaster) return null;
  return {
    displaySrc: directRaster.pngDataUrl,
    pngDataUrl: directRaster.pngDataUrl,
    width: directRaster.width,
    height: directRaster.height,
  };
};

/**
 * Resolves the authoritative registered College Name and College Logo for the active tenant
 * (or Super Admin target college/campus) directly from the Backend.
 * Never returns hardcoded fallback names/logos, and throws on missing name or cross-tenant denial.
 */
export const resolvePdfCollegeBranding = async ({ collegeId = null, campusId = null } = {}) => {
  const token = getAuthToken() || "";
  const scopedCollegeId = collegeId && Number(collegeId) > 0 ? Number(collegeId) : null;
  const scopedCampusId = campusId && Number(campusId) > 0 ? Number(campusId) : null;
  const requestKey = `${token.slice(-16)}:${scopedCollegeId || ""}:${scopedCampusId || ""}`;

  if (inFlightBrandingRequests.has(requestKey)) {
    return inFlightBrandingRequests.get(requestKey);
  }

  const promise = (async () => {
    const params = {};
    if (scopedCollegeId) params.collegeId = scopedCollegeId;
    if (scopedCampusId) params.campusId = scopedCampusId;

    let payload = null;
    try {
      const res = await apiClient.get(apiEndpoints.settingsTemplates.collegeBranding, {
        params,
        skipGlobalLoader: true,
        skipAuthRedirect: true,
      });
      payload = res?.data?.data ?? res?.data ?? null;
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401 || status === 403) {
        const message =
          err?.response?.data?.message ||
          "Unauthorized or cross-tenant PDF branding request.";
        throw new Error(message);
      }
      // Only fall back to verified authenticated session college if request failed transiently
      const user = getAuthUser();
      const sessionCollegeName = String(user?.collegeName || "").trim();
      const sessionCollegeId = Number(user?.collegeId || 0);
      if (
        sessionCollegeName &&
        (!scopedCollegeId || !sessionCollegeId || scopedCollegeId === sessionCollegeId)
      ) {
        payload = {
          collegeId: sessionCollegeId || scopedCollegeId || 0,
          collegeName: sessionCollegeName,
          logoUrl: user?.collegeLogo || null,
          logoDataUri: null,
        };
      } else {
        throw new Error(
          err?.response?.data?.message ||
            "Registered college branding could not be resolved for PDF generation."
        );
      }
    }

    const resolvedName = String(payload?.collegeName || "").trim();
    if (!resolvedName) {
      throw new Error(
        "Registered college name could not be resolved. PDF export aborted."
      );
    }

    let logoAsset = null;
    if (payload?.logoDataUri) {
      logoAsset = await loadPdfLogoAsset(payload.logoDataUri);
    }
    if (!logoAsset && payload?.logoUrl) {
      logoAsset = await loadPdfLogoAsset(payload.logoUrl);
    }

    return {
      collegeId: Number(payload?.collegeId || scopedCollegeId || 0),
      collegeName: resolvedName,
      logoUrl: payload?.logoUrl || null,
      logoDataUrl: logoAsset?.displaySrc || null,
      pngLogoDataUrl: logoAsset?.pngDataUrl || null,
      logoWidth: logoAsset?.width || 0,
      logoHeight: logoAsset?.height || 0,
      hasLogo: Boolean(logoAsset?.pngDataUrl || logoAsset?.displaySrc),
    };
  })().finally(() => {
    inFlightBrandingRequests.delete(requestKey);
  });

  inFlightBrandingRequests.set(requestKey, promise);
  return promise;
};

/**
 * Renders a shared institutional header inside a jsPDF document (supports both 'mm' and 'pt' units).
 * Displays ONLY the registered College Logo (preserving aspect ratio) and registered College Name.
 * Supports multi-line wrapping for long college names and optional right-hand document badge.
 */
export const renderJsPdfBrandingHeader = (doc, branding, options = {}) => {
  if (!doc || !branding?.collegeName) {
    throw new Error("Valid jsPDF instance and registered college branding are required.");
  }

  const pageW = doc.internal.pageSize.getWidth();
  const isPt = options.unit === "pt" || (!options.unit && pageW > 300);
  const s = isPt ? 72 / 25.4 : 1; // scale from mm to document units

  const marginX = options.marginX ?? 14 * s;
  const topY = options.topY ?? 10 * s;
  const logoBoxSize = options.logoSize ?? 12 * s;
  const logoGap = 4 * s;
  const primaryColor = options.primaryColor || [15, 23, 42];
  const accentColor = options.accentColor || [30, 58, 138];
  const mutedColor = options.mutedColor || [100, 116, 139];
  const borderColor = options.borderColor || [203, 213, 225];
  const documentTitle = options.documentTitle ? String(options.documentTitle).trim() : "";
  const documentSubtitle = options.documentSubtitle ? String(options.documentSubtitle).trim() : "";
  const centerAlign = Boolean(options.centerAlign);
  const uppercaseName = options.uppercaseName !== false;

  const collegeName = uppercaseName
    ? String(branding.collegeName).trim().toUpperCase()
    : String(branding.collegeName).trim();

  const rightColWidth = documentTitle ? 58 * s : 0;
  const logoOccupiedWidth = branding.hasLogo && branding.pngLogoDataUrl ? logoBoxSize + logoGap : 0;
  const availableTextWidth = Math.max(
    40 * s,
    pageW - marginX * 2 - logoOccupiedWidth - (rightColWidth > 0 ? rightColWidth + 4 * s : 0)
  );

  let fontSize = options.fontSize ?? (isPt ? 15 : 14);
  if (collegeName.length > 70) fontSize = Math.max(10, fontSize - 3);
  else if (collegeName.length > 45) fontSize = Math.max(11, fontSize - 2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(fontSize);
  const nameLines = doc.splitTextToSize(collegeName, availableTextWidth);
  const lineHeight = fontSize * (isPt ? 1.25 : 0.44);
  const nameBlockHeight = Math.max(logoBoxSize, nameLines.length * lineHeight);

  if (branding.hasLogo && branding.pngLogoDataUrl) {
    try {
      const naturalW = branding.logoWidth || 1;
      const naturalH = branding.logoHeight || 1;
      const ratio = Math.min(logoBoxSize / naturalW, logoBoxSize / naturalH);
      const drawW = naturalW * ratio;
      const drawH = naturalH * ratio;
      const drawX = marginX + (logoBoxSize - drawW) / 2;
      const drawY = topY + Math.max(0, (nameBlockHeight - drawH) / 2);
      doc.addImage(branding.pngLogoDataUrl, "PNG", drawX, drawY, drawW, drawH);
    } catch {
      // Omit invalid logo cleanly without failing PDF export
    }
  }

  doc.setTextColor(...primaryColor);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(fontSize);

  const textStartX = centerAlign
    ? marginX + logoOccupiedWidth + availableTextWidth / 2
    : marginX + logoOccupiedWidth;
  const textStartY =
    topY +
    Math.max(0, (nameBlockHeight - nameLines.length * lineHeight) / 2) +
    lineHeight * 0.78;

  doc.text(nameLines, textStartX, textStartY, {
    align: centerAlign ? "center" : "left",
  });

  let rightBottomY = topY;
  if (documentTitle) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(options.titleFontSize ?? (isPt ? 11 : 10.5));
    doc.setTextColor(...accentColor);
    const titleLines = doc.splitTextToSize(documentTitle, rightColWidth);
    const titleY = topY + (isPt ? 12 : 4.2);
    doc.text(titleLines, pageW - marginX, titleY, { align: "right" });
    rightBottomY = titleY + titleLines.length * (isPt ? 13 : 4.5);

    if (documentSubtitle) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(options.subtitleFontSize ?? (isPt ? 8.5 : 8));
      doc.setTextColor(...mutedColor);
      doc.text(documentSubtitle, pageW - marginX, rightBottomY, { align: "right" });
      rightBottomY += isPt ? 10 : 3.5;
    }
  }

  const contentBottomY = Math.max(topY + nameBlockHeight, rightBottomY);
  const lineY = contentBottomY + 3.5 * s;

  if (options.showDivider !== false) {
    doc.setDrawColor(...borderColor);
    doc.setLineWidth(isPt ? 0.9 : 0.35);
    doc.line(marginX, lineY, pageW - marginX, lineY);
  }

  return {
    nextY: lineY + 4.5 * s,
    contentBottomY,
    isPt,
  };
};

/**
 * Builds clean institutional HTML header markup for print/popup-to-PDF documents.
 * Renders ONLY registered College Logo (when available) and registered College Name.
 */
export const buildPrintBrandingHeaderHtml = (branding, options = {}) => {
  if (!branding?.collegeName) {
    throw new Error("Registered college name could not be resolved for print header.");
  }

  const name = escapeBrandingHtml(branding.collegeName.trim());
  const accentColor = escapeBrandingHtml(options.accentColor || "#1e3a8a");
  const borderColor = escapeBrandingHtml(options.borderColor || "#cbd5e1");
  const rightTitle = options.documentTitle ? escapeBrandingHtml(options.documentTitle) : "";
  const rightSubtitle = options.documentSubtitle ? escapeBrandingHtml(options.documentSubtitle) : "";
  const logoSrc = branding.logoDataUrl || branding.pngLogoDataUrl || "";

  const logoHtml = logoSrc
    ? `<img src="${escapeBrandingHtml(logoSrc)}" alt="${name}" onerror="this.style.display='none'" style="max-height:46px;max-width:46px;width:auto;height:auto;object-fit:contain;display:block;flex-shrink:0;" />`
    : "";

  const rightHtml = rightTitle
    ? `<div style="text-align:right;flex-shrink:0;">
         <div style="font-size:13px;font-weight:700;color:${accentColor};text-transform:uppercase;letter-spacing:0.4px;">${rightTitle}</div>
         ${rightSubtitle ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${rightSubtitle}</div>` : ""}
       </div>`
    : "";

  return `<header style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:10px;margin-bottom:14px;border-bottom:2px solid ${borderColor};">
    <div style="display:flex;align-items:center;gap:12px;min-width:0;flex:1;">
      ${logoHtml}
      <div style="font-size:18px;font-weight:800;color:#0f172a;line-height:1.25;word-break:break-word;text-transform:uppercase;">${name}</div>
    </div>
    ${rightHtml}
  </header>`;
};
