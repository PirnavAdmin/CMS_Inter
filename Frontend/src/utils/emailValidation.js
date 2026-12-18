export const normalizeEmailInput = (value) => String(value ?? "").toLowerCase();

export const normalizeEmailAddress = (value) => String(value ?? "").trim().toLowerCase();

export const isValidEmailAddress = (value) => {
  const email = normalizeEmailAddress(value);
  if (!email || email.length > 150 || email.includes("..")) return false;
  return /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(email);
};

export const validateEmailField = (
  value,
  {
    required = false,
    requiredMessage = "Email address is required.",
    invalidMessage = "Please enter a valid email address.",
  } = {}
) => {
  const normalized = normalizeEmailAddress(value);
  if (!normalized) {
    return required ? requiredMessage : "";
  }
  return isValidEmailAddress(normalized) ? "" : invalidMessage;
};
