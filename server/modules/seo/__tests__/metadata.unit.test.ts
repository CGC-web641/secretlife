import { describe, expect, it } from "vitest";
import { cleanPath, truncateWords } from "../domain/text";
import { buildMetadata, collectionMeta, DESCRIPTION_MAX, homeMeta, pageMeta, privateMeta, productMeta, TITLE_MAX, TITLE_SUFFIX } from "../metadata";
import { categoryDto, productDto } from "./fixtures";

/** The <title> a page ends up with: the root layout's "%s | Secret Life" template, unless absolute. */
function renderedTitle(title: unknown): string {
  if (typeof title === "string") return `${title}${TITLE_SUFFIX}`;
  if (title && typeof title === "object" && "absolute" in title && typeof title.absolute === "string") return title.absolute;
  throw new Error(`unexpected title ${JSON.stringify(title)}`);
}

describe("truncateWords", () => {
  it("leaves short text alone and collapses whitespace", () => {
    expect(truncateWords("  Frames  for\nbirthdays ", 60)).toBe("Frames for birthdays");
  });

  it("cuts on a word boundary, within the limit, with an ellipsis and no trailing punctuation", () => {
    const text = "Turn your birthday, anniversary and wedding photos into framed keepsakes, delivered island-wide.";
    const out = truncateWords(text, 40);
    expect(out.length).toBeLessThanOrEqual(40);
    expect(out).toBe("Turn your birthday, anniversary and…");
    expect(text.startsWith(out.slice(0, -1))).toBe(true);
  });

  it("cuts one very long word rather than returning almost nothing", () => {
    expect(truncateWords("Supercalifragilisticexpialidocious frame", 20)).toBe("Supercalifragilisti…");
  });
});

describe("titles and descriptions", () => {
  it("uses the product's SEO fields when the owner set them", () => {
    const meta = productMeta(productDto({ seoTitle: "Birthday Photo Frames | Custom", seoDescription: "Custom birthday frames made in Sri Lanka." }));
    expect(meta.title).toBe("Birthday Photo Frames | Custom");
    expect(meta.description).toBe("Custom birthday frames made in Sri Lanka.");
  });

  it("falls back to the product's name and description, inside the limits", () => {
    const meta = productMeta(productDto({ description: "word ".repeat(80) }));
    expect(renderedTitle(meta.title)).toBe("Birthday Memory Frame: Custom Photo Frame | Secret Life");
    expect(renderedTitle(meta.title).length).toBeLessThanOrEqual(TITLE_MAX);
    expect(String(meta.description).length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(String(meta.description).endsWith("word…")).toBe(true);
  });

  it("drops the brand suffix and truncates a title that would be too long with it", () => {
    const meta = productMeta(productDto({ name: "Our Very Special Hand Finished Anniversary Names And Dates Frame" }));
    const title = renderedTitle(meta.title);
    expect(title.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(title).not.toContain("Secret Life");
    expect(title.endsWith("…")).toBe(true);
  });

  it("uses a category's SEO fields, else its name and description with the intro", () => {
    const view = { slug: "birthday", name: "Birthday", description: "Frames for birthdays.", category: categoryDto({ intro: "Celebrate every year." }) };
    expect(collectionMeta(view).description).toBe("Frames for birthdays. Celebrate every year.");
    expect(renderedTitle(collectionMeta(view).title)).toBe("Birthday: Photo Frames & Gifts in Sri Lanka | Secret Life");
    const custom = collectionMeta({ ...view, category: categoryDto({ seoTitle: "Birthday Frames", seoDescription: "Gifts for birthdays." }) });
    expect(custom.title).toBe("Birthday Frames");
    expect(custom.description).toBe("Gifts for birthdays.");
  });

  it("gives the home page an absolute, brand-first title", () => {
    expect(renderedTitle(homeMeta().title)).toBe("Secret Life | Personalised Photo Frames & Wall Art in Sri Lanka");
    expect(homeMeta().alternates?.canonical).toBe("/");
  });
});

describe("canonicals", () => {
  it("strips the query string, fragment, duplicate and trailing slashes", () => {
    expect(cleanPath("/collections/birthday?sort=price-asc#grid")).toBe("/collections/birthday");
    expect(cleanPath("//products//frame/")).toBe("/products/frame");
    expect(cleanPath("")).toBe("/");
    expect(buildMetadata({ title: "X", description: "Y", path: "/collections/birthday?sort=newest" }).alternates?.canonical).toBe("/collections/birthday");
  });

  it("points each page type at its own clean URL", () => {
    expect(productMeta(productDto()).alternates?.canonical).toBe("/products/birthday-memory-frame");
    expect(collectionMeta({ slug: "wall-art", name: "Wall Art", description: "Prints.", category: null }).alternates?.canonical).toBe("/collections/wall-art");
    expect(pageMeta({ slug: "shipping", title: "Shipping", description: "Delivery." }).alternates?.canonical).toBe("/pages/shipping");
  });
});

describe("noindex", () => {
  it("indexes products, collections, home and approved pages", () => {
    for (const meta of [productMeta(productDto()), homeMeta(), pageMeta({ slug: "shipping", title: "Shipping", description: "Delivery." })]) {
      expect(meta.robots).toBeUndefined();
    }
  });

  it("keeps draft legal pages out of the index but lets links be followed", () => {
    expect(pageMeta({ slug: "terms", title: "Terms (draft)", description: "Terms.", draft: true }).robots).toEqual({ index: false, follow: true });
  });

  it("marks private pages noindex, nofollow, with no canonical", () => {
    const meta = privateMeta("Your account");
    expect(meta.robots).toEqual({ index: false, follow: false });
    expect(meta.alternates).toBeUndefined();
  });
});
