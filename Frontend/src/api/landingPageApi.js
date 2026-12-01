import apiClient from "./apiClient";
import { apiEndpoints } from "./apiEndpoints";
import { getAuthToken } from "../modules/auth/authStorage.js";

let inFlightGetConfig = null;
let inFlightConfigToken = null;
let inFlightGetPublic = null;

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
          const cfgRes = await apiClient.get(configEndpoint, {
            params: collegeId ? { campusId: collegeId } : {},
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
    try {
      let res = null;
      // 1. Save to SaaS platform configuration (/api/v1/landing-page-config) which persists HeaderBrandJson into LandingPageConfigs
      try {
        const configEndpoint = apiEndpoints.landingPageConfig?.save || "/api/v1/landing-page-config";
        const configResponse = await apiClient.put(configEndpoint, payload);
        if (configResponse.data?.data) res = configResponse.data.data;
      } catch (err) {
        console.warn("Saving to landing-page-config endpoint warning:", err?.message || err);
      }

      // 2. Also save to /api/v1/landing-page/config for college-level backward compatibility
      try {
        const response = await apiClient.put(apiEndpoints.landingPage.saveConfig, payload);
        if (!res && response.data?.data) res = response.data.data;
      } catch (err) {
        console.warn("Saving to landing-page/config endpoint warning:", err?.message || err);
      }

      return res || payload;
    } catch (err) {
      console.error("Failed to save landing page config to server:", err);
      throw err;
    }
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
          const cfgRes = await apiClient.get(configEndpoint);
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
