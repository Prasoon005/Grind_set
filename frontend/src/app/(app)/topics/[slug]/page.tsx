import { TOPIC_SLUGS } from "@/lib/topic-slugs";
import { TopicPageClient } from "./topic-view";

// Topics are a fixed set, so every topic page is prerendered (keeps the URL resolvable at build time).
export function generateStaticParams() {
  return TOPIC_SLUGS.map((slug) => ({ slug }));
}

export default function TopicPage() {
  return <TopicPageClient />;
}
