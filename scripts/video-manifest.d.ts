export interface ManifestIssues {
  video: string[];
  screenshots: {
    main: string[];
    videoGuides: string[];
  };
}

export function checkManifest(): ManifestIssues;
export function updateVideoManifest(): void;
export function updateMainScreenshotManifest(): void;
export function updateVideoGuidesScreenshotManifest(): void;
