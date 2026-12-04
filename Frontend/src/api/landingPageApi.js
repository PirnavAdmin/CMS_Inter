import apiClient from "./apiClient";
import { apiEndpoints } from "./apiEndpoints";
import { getAuthToken } from "../modules/auth/authStorage.js";

let inFlightGetConfig = null;
let inFlightConfigToken = null;
let inFlightGetPublic = null;

const LANDING_CONFIG_CACHE_KEY = "cms_saas_landing_config_v1";
const LANDING_CONFIG_UPDATED_KEY = "cms_saas_landing_config_updated_at";

export const landingPageApi = {
  async getConfig(collegeId = null) {
    const token = getAuthToken();
    if (inFlightGetConfig && !collegeId && inFlightConfigToken === token) {
      return inFlightGetConfig;
    }
    const fetchPromise = (async () => {
      try {
        // Try platform config first (/api/v1/landing-page-config) which has full HeaderBrandJson
        try {
          const configEndpoint = apiEndpoints.landingPageConfig?.get || "/api/v1/landing-page-config";
          const cfgParams = { _t: Date.now() };
          if (collegeId) cfgParams.campusId = collegeId;
          const cfgRes = await apiClient.get(configEndpoint, {
            params: cfgParams,
          });
          if (cfgRes.data?.data) return cfgRes.data.data;
        } catch {
          // Fall back to landing-page/config
        }

        const params = { _t: Date.now() };
        if (collegeId) params.collegeId = collegeId;
        const response = await apiClient.get(apiEndpoints.landingPage.getConfig, {
          params,
        });
        if (response.data?.success === false) throw new Error(response.data.message || "Unable to load branding configuration.");
        return response.data?.data ?? response.data ?? null;
      } finally {
        if (!collegeId && inFlightGetConfig === fetchPromise) { inFlightGetConfig = null; inFlightConfigToken = null; }
      }
    })();
    if (!collegeId) { inFlightGetConfig = fetchPromise; inFlightConfigToken = token; }
    return fetchPromise;
  },

  async saveConfig(payload) {
    const configEndpoint = apiEndpoints.landingPageConfig?.save || "/api/v1/landing-page-config";
    const configResponse = await apiClient.put(configEndpoint, payload);
    if (configResponse.data?.success === false) {
      throw new Error(configResponse.data?.message || "Failed to save landing page configuration.");
    }
    const saved = configResponse.data?.data ?? configResponse.data ?? payload;

    // Secondary sync to college-level config if available (best-effort)
    try {
      await apiClient.put(apiEndpoints.landingPage.saveConfig, payload);
    } catch {
      // Primary platform configuration is already persisted above
    }

    // Invalidate local cache & broadcast live update to any open Landing Page tab
    try {
      window.sessionStorage?.removeItem(LANDING_CONFIG_CACHE_KEY);
      window.localStorage?.setItem(LANDING_CONFIG_UPDATED_KEY, String(Date.now()));
      if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel("cms-landing-config");
        channel.postMessage({ type: "landing-config-updated", data: saved });
        channel.close();
      }
      window.dispatchEvent(new CustomEvent("cms-landing-config-updated", { detail: saved }));
    } catch {
      // Ignore storage/broadcast errors in restricted browser contexts
    }

    return saved;
  },

  async uploadImage(file, slot = "asset", collegeId = null) {
    try {
      const formData = new FormData();
      formData.append("file", file);
      const params = { slot };
      if (collegeId) params.collegeId = collegeId;
      const response = await apiClient.post(apiEndpoints.landingPage.uploadImage, formData, {
        params,
        headers: { "Content-Type": "multipart/form-data" },
      });
      return response.data?.url ?? response.data?.data?.url ?? null;
    } catch (err) {
      console.error(`Failed to upload landing page image for slot ${slot}:`, err);
      throw err;
    }
  },

  async getPublicConfig(collegeCode = null, collegeId = null) {
    if (inFlightGetPublic && !collegeCode && !collegeId) {
      return inFlightGetPublic;
    }
    const fetchPromise = (async () => {
      try {
        // First try platform config which stores HeaderBrandJson
        try {
          const configEndpoint = apiEndpoints.landingPageConfig?.get || "/api/v1/landing-page-config";
          const pubParams = { _t: Date.now() };
          if (collegeId) pubParams.campusId = collegeId;
          const cfgRes = await apiClient.get(configEndpoint, { params: pubParams });
          if (cfgRes.data?.data) return cfgRes.data.data;
        } catch {
          // Fall back to public endpoint
        }

        const params = { _t: Date.now() };
        if (collegeCode) params.collegeCode = collegeCode;
        if (collegeId) params.collegeId = collegeId;
        const response = await apiClient.get(apiEndpoints.landingPage.getPublic, {
          params,
          validateStatus: (status) => status < 500,
        });
        if (response.status === 404) {
          return null;
        }
        return response.data?.data ?? response.data ?? null;
      } catch {
        return null;
      } finally {
        if (!collegeCode && !collegeId) inFlightGetPublic = null;
      }
    })();
    if (!collegeCode && !collegeId) inFlightGetPublic = fetchPromise;
    return fetchPromise;
  },
};

export default landingPageApi;
