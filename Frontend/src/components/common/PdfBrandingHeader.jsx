import React, { useEffect, useState } from "react";
import { resolvePdfCollegeBranding } from "../../utils/pdfBranding.js";

/**
 * Reusable React institutional branding header for PDF print/preview views.
 * Displays strictly the registered College Logo (when available) and College Name.
 */
export default function PdfBrandingHeader({
  branding: providedBranding = null,
  collegeId = null,
  campusId = null,
  documentTitle = "",
  documentSubtitle = "",
  center = false,
  className = "",
  logoSize = 44,
  borderColor = "#cbd5e1",
  accentColor = "#1e3a8a",
  onBrandingResolved = null,
}) {
  const [resolvedBranding, setResolvedBranding] = useState(providedBranding);
  const [logoHidden, setLogoHidden] = useState(false);

  useEffect(() => {
    setLogoHidden(false);
    if (providedBranding?.collegeName) {
      setResolvedBranding(providedBranding);
      return;
    }

    let active = true;
    resolvePdfCollegeBranding({ collegeId, campusId })
      .then((b) => {
        if (!active) return;
        setResolvedBranding(b);
        onBrandingResolved?.(b);
      })
      .catch(() => {
        // Component renders cleanly without hardcoded college fallback on transient failure
      });

    return () => {
      active = false;
    };
  }, [providedBranding, collegeId, campusId]);

  const effective = providedBranding?.collegeName ? providedBranding : resolvedBranding;
  const collegeName = effective?.collegeName || "";
  const logoSrc = !logoHidden ? effective?.logoDataUrl || effective?.pngLogoDataUrl || null : null;

  if (!collegeName) {
    return null;
  }

  return (
    <div
      className={className}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: center && !documentTitle ? "center" : "space-between",
        gap: "12px",
        paddingBottom: "10px",
        marginBottom: "12px",
        borderBottom: `2px solid ${borderColor}`,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: center && !documentTitle ? "center" : "flex-start",
          gap: "12px",
          minWidth: 0,
          flex: 1,
        }}
      >
        {logoSrc && (
          <img
            src={logoSrc}
            alt={collegeName}
            onError={() => setLogoHidden(true)}
            style={{
              maxHeight: `${logoSize}px`,
              maxWidth: `${logoSize}px`,
              width: "auto",
              height: "auto",
              objectFit: "contain",
              display: "block",
              flexShrink: 0,
            }}
          />
        )}
        <div
          style={{
            fontSize: "17px",
            fontWeight: 800,
            color: "#0f172a",
            lineHeight: 1.25,
            wordBreak: "break-word",
            textTransform: "uppercase",
            textAlign: center && !documentTitle && !logoSrc ? "center" : "left",
          }}
        >
          {collegeName}
        </div>
      </div>

      {documentTitle ? (
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div
            style={{
              fontSize: "12px",
              fontWeight: 700,
              color: accentColor,
              textTransform: "uppercase",
              letterSpacing: "0.4px",
            }}
          >
            {documentTitle}
          </div>
          {documentSubtitle ? (
            <div style={{ fontSize: "10.5px", color: "#64748b", marginTop: "2px" }}>
              {documentSubtitle}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
