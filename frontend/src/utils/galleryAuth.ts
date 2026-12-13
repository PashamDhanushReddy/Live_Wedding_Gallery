export const GALLERY_TOKEN_KEY = "gallery_token";
export const PHOTOGRAPHER_TOKEN_KEY = "photographer_token";

export function getGalleryAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  if (typeof localStorage === "undefined") return headers;

  const galleryToken = localStorage.getItem(GALLERY_TOKEN_KEY);
  const photographerToken = localStorage.getItem(PHOTOGRAPHER_TOKEN_KEY);

  if (galleryToken) {
    headers["X-Gallery-Token"] = galleryToken;
  }
  if (photographerToken) {
    headers["Authorization"] = `Token ${photographerToken}`;
    headers["X-Photographer-Token"] = photographerToken;
  }
  return headers;
}

export function hasGalleryAccess(): boolean {
  if (typeof localStorage === "undefined") return false;
  return Boolean(
    localStorage.getItem(GALLERY_TOKEN_KEY) ||
      localStorage.getItem(PHOTOGRAPHER_TOKEN_KEY)
  );
}

export function clearGalleryToken(): void {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(GALLERY_TOKEN_KEY);
}
