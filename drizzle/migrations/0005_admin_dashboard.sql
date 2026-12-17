CREATE TABLE `analytics_events` (
	`id` text PRIMARY KEY NOT NULL,
	`ts` integer NOT NULL,
	`type` text DEFAULT 'pageview' NOT NULL,
	`path` text NOT NULL,
	`referrer_host` text,
	`utm_source` text,
	`utm_medium` text,
	`utm_campaign` text,
	`utm_content` text,
	`utm_term` text,
	`device` text,
	`browser` text,
	`country` text,
	`city` text,
	`consented` integer DEFAULT false NOT NULL,
	`visitor_key` text NOT NULL,
	`session_key` text NOT NULL,
	`visitor_id` text,
	`user_id` text,
	`is_landing` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `analytics_events_ts_idx` ON `analytics_events` (`ts`);--> statement-breakpoint
CREATE INDEX `analytics_events_path_ts_idx` ON `analytics_events` (`path`,`ts`);--> statement-breakpoint
CREATE INDEX `analytics_events_visitor_idx` ON `analytics_events` (`visitor_id`);--> statement-breakpoint
CREATE INDEX `analytics_events_user_idx` ON `analytics_events` (`user_id`,`ts`);--> statement-breakpoint
CREATE TABLE `consents` (
	`id` text PRIMARY KEY NOT NULL,
	`consent_id` text NOT NULL,
	`user_id` text,
	`analytics` integer NOT NULL,
	`marketing` integer NOT NULL,
	`version` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `consents_consent_id_idx` ON `consents` (`consent_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `consents_user_idx` ON `consents` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `content_pages` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`kind` text DEFAULT 'page' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`title_en` text NOT NULL,
	`title_id` text NOT NULL,
	`body_en` text DEFAULT '' NOT NULL,
	`body_id` text DEFAULT '' NOT NULL,
	`seo_title_en` text,
	`seo_title_id` text,
	`seo_description_en` text,
	`seo_description_id` text,
	`og_image_url` text,
	`indexable` integer DEFAULT true NOT NULL,
	`faq` text NOT NULL,
	`published_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "content_pages_kind_check" CHECK(kind in ('page', 'post')),
	CONSTRAINT "content_pages_status_check" CHECK(status in ('draft', 'published'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `content_pages_slug_unique` ON `content_pages` (`slug`);--> statement-breakpoint
CREATE INDEX `content_pages_kind_status_idx` ON `content_pages` (`kind`,`status`,`published_at`);--> statement-breakpoint
CREATE TABLE `site_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `visitor_links` (
	`visitor_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `visitor_links_user_idx` ON `visitor_links` (`user_id`);