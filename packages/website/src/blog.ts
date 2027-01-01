import { type CollectionEntry, getCollection } from "astro:content";

export type Post = CollectionEntry<"blog">;

const images = import.meta.glob<{ default: ImageMetadata }>("./assets/blog/*.png", { eager: true });

export const getPosts = async () =>
  (await getCollection("blog", ({ data }) => !data.draft)).sort(
    (a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime(),
  );

export const getImage = (post: Post) =>
  images[`./assets/blog/${post.data.image?.split("/").pop()}`]?.default;

/** "How Ruth Followed God: Loyalty and Love" -> ["How Ruth Followed God", "Loyalty and Love"] */
export const splitTitle = (title: string) => {
  const [, main = title, rest] = title.match(/^(.+?(?:\?|(?=:))):?\s+(.+)$/) ?? [];
  return [main, rest] as const;
};
