import React, { useState, useEffect } from "react";
import {
  Building2,
  Search,
  ExternalLink,
  ArrowRight,
  ShieldCheck,
  X,
  School,
  Lock,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import apiClient from "@/api/apiClient.js";

export default function FindCampusModal({ isOpen, onClose }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [campuses, setCampuses] = useState([]);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!isOpen) return;
    async function loadCampuses() {
      setLoading(true);
      try {
        const res = await apiClient.get("/api/v1/campus", {
          params: { isActive: true },
          validateStatus: (status) => status < 500,
        });
        const data = Array.isArray(res.data) ? res.data : res.data?.data || [];
        if (Array.isArray(data) && data.length > 0) {
          const mapped = data.map((c) => ({
            id: c.campusId || c.id,
            name: c.campusName || c.name,
            code: c.campusCode || c.code || "CAMPUS",
            location: [c.city, c.state].filter(Boolean).join(", ") || "Main Campus",
            collegeId: c.collegeId || 1,
            slug: (c.campusName || "").toLowerCase().replace(/[^a-z0-9]/g, "-"),
          }));
          setCampuses(mapped);
        }
      } catch (err) {
        console.warn("Could not load campus list dynamically:", err);
      } finally {
        setLoading(false);
      }
    }
    loadCampuses();
  }, [isOpen]);

  if (!isOpen) return null;

  const filtered = campuses.filter(
    (c) =>
      c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.location.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleSelectCampus = (campus) => {
    onClose();
    navigate(`/login?campus=${encodeURIComponent(campus.code || campus.id)}`);
  };

  return (
    <div className="saas-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="saas-modal-content" onClick={(e) => e.stopPropagation()}>
        <header className="saas-modal-header">
          <div className="modal-title-group">
            <h2>Find Your Campus Portal</h2>
            <p>Select your institution to access your secure college management workspace.</p>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close modal">
            <X size={20} />
          </button>
        </header>

        <div className="saas-modal-search">
          <Search size={18} className="search-icon" />
          <input
            type="text"
            placeholder="Search by campus name, branch code, or city..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            autoFocus
          />
        </div>

        <div className="saas-college-list">
          {loading ? (
            <div className="college-loading-state">Loading active institutions...</div>
          ) : filtered.length === 0 ? (
            <div className="college-empty-state">
              {searchTerm ? (
                <>No campus found matching &ldquo;{searchTerm}&rdquo;. Please verify your branch name or contact your campus administrator.</>
              ) : (
                <>Enter your college or campus name above to access your institution&rsquo;s login portal.</>
              )}
            </div>
          ) : (
            filtered.map((campus) => (
              <div
                key={campus.id}
                className="college-item"
                onClick={() => handleSelectCampus(campus)}
              >
                <div className="college-icon-box">
                  <School size={20} />
                </div>
                <div className="college-info">
                  <h4>{campus.name}</h4>
                  <div className="college-meta">
                    <span className="college-code">{campus.code}</span>
                    <span>•</span>
                    <span>{campus.location}</span>
                  </div>
                </div>
                <div className="college-action-arrow">
                  <span>Enter Portal</span>
                  <ArrowRight size={16} />
                </div>
              </div>
            ))
          )}
        </div>

        <footer className="saas-modal-footer">
          <div className="security-note">
            <ShieldCheck size={16} className="text-blue" />
            <span>Encrypted SSO Gateway • Strict Tenant Data Isolation</span>
          </div>
          <a href="/login" className="direct-login-link" onClick={onClose}>
            Direct Staff Login &rarr;
          </a>
        </footer>
      </div>
    </div>
  );
}
