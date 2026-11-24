import type { CollectionEntry } from 'astro:content';

export type BlogEntry = CollectionEntry<'blog' | 'blogEl'>;

export function getVisibleBlogPosts<Post extends BlogEntry>(posts: Post[]) {
	return posts
		.filter((post) => import.meta.env.DEV || !post.data.draft)
		.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}
