import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const blogSchema = () =>
	z.object({
		title: z.string(),
		description: z.string(),
		pubDate: z.coerce.date(),
		updatedDate: z.coerce.date().optional(),
		draft: z.boolean().default(false),
		tags: z.array(z.string()).default([]),
		audience: z.array(z.enum(['frontend', 'backend'])).min(1),
	});

const blog = defineCollection({
	loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' }),
	schema: blogSchema,
});

const blogEl = defineCollection({
	loader: glob({ base: './src/content/blog-el', pattern: '*.md' }),
	schema: blogSchema,
});

export const collections = { blog, blogEl };
