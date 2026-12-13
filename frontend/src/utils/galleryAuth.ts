export const GALLERY_TOKEN_KEY = "gallery_token";
export const PHOTOGRAPHER_TOKEN_KEY = "photographer_token";

export function getGalleryToken(): string | null {
  if (typeof sessionStorage === "undefined") return null;
  return sessionStorage.getItem(GALLERY_TOKEN_KEY);
}

export function setGalleryToken(token: string): void {
  if (typeof sessionStorage !== "undefined") {
    sessionStorage.setItem(GALLERY_TOKEN_KEY, token);
  }
  if (typeof localStorage !== "undefined") {
    localStorage.removeItem(GALLERY_TOKEN_KEY);
  }
}

export function hasGalleryAccess(): boolean {
  return Boolean(getGalleryToken());
}

export function clearGalleryToken(): void {
  if (typeof sessionStorage !== "undefined") {
    sessionStorage.removeItem(GALLERY_TOKEN_KEY);
  }
  if (typeof localStorage !== "undefined") {
    localStorage.removeItem(GALLERY_TOKEN_KEY);
  }
}

export function getGalleryAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const galleryToken = getGalleryToken();
  if (galleryToken) {
    headers["X-Gallery-Token"] = galleryToken;
  }

  if (typeof localStorage !== "undefined") {
    const photographerToken = localStorage.getItem(PHOTOGRAPHER_TOKEN_KEY);
    if (photographerToken) {
      headers["Authorization"] = `Token ${photographerToken}`;
      headers["X-Photographer-Token"] = photographerToken;
    }
  }
  return headers;
}
