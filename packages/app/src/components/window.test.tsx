import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { PEOPLE } from "@christianai/shared/constants/people.ts";
import { renderToString } from "react-dom/server";
import { Window } from "./window";

const pictureOf = (name: string, src?: string) =>
  renderToString(<Window name={name} src={src} />).match(/<img[^>]* src="([^"]+)"/)?.[1];

test("a person with a cut-out is found by name or by picture address", () => {
  expect(pictureOf("Jesus Christ")).toBe("/images/jesus-person.webp");
  expect(pictureOf("The prophet Moses")).toBe("/images/moses-person.webp");
  expect(pictureOf("The prophet", "https://app.test/images/moses.webp")).toBe(
    "/images/moses-person.webp",
  );
});

test("the picture address decides before the name", () => {
  expect(pictureOf("Mary, mother of Jesus", "/images/mary.webp")).not.toContain("jesus");
});

test("each person has a cut-out", () => {
  for (const [slug, name] of Object.entries(PEOPLE)) {
    const picture = `/images/${slug}-person.webp`;
    expect(pictureOf(name)).toBe(picture);
    expect(existsSync(`${import.meta.dir}/../../public${picture}`)).toBe(true);
  }
});

test("everyone else keeps their own picture", () => {
  expect(pictureOf("Noah", "/images/noah.webp")).toBe("/images/noah.webp");
  // The API sends null for a person without a picture.
  expect(pictureOf("Noah", null as never)).toBeUndefined();
});
