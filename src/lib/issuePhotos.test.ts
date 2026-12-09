import { describe, expect, it } from "vitest";
import { fitWithin, issuePhotoError, issuePhotoPath, MAX_ISSUE_PHOTOS } from "./issuePhotos";

describe("inspection issue photos", () => {
  it("allows up to six photos per issue", () => {
    const photo = { type: "image/jpeg", size: 1000 };
    expect(issuePhotoError(photo, MAX_ISSUE_PHOTOS - 1)).toBeNull();
    expect(issuePhotoError(photo, MAX_ISSUE_PHOTOS)).toMatch(/at most 6/);
  });

  it("only accepts pictures", () => {
    expect(issuePhotoError({ type: "application/pdf", size: 1000 }, 0)).toBe("Choose a photo");
    expect(issuePhotoError({ type: "image/heic", size: 1000 }, 0)).toBeNull();
  });

  it("shrinks large photos to a 1280px longest edge and never enlarges", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1280, height: 960 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 960, height: 1280 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("files each photo under its issue", () => {
    expect(issuePhotoPath("issue-1", "abc")).toBe("issue-1/abc.jpg");
  });
});
