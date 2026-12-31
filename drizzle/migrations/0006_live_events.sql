CREATE TABLE `live_events` (
	`tournament_id` text PRIMARY KEY NOT NULL,
	`best_of` integer NOT NULL,
	`rounds` integer NOT NULL,
	`top_cut` integer NOT NULL,
	`third_place_match` integer DEFAULT false NOT NULL,
	`seed` text NOT NULL,
	`stage` text DEFAULT 'swiss' NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`tournament_id`) REFERENCES `tournaments`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "live_events_version_check" CHECK(version >= 0),
	CONSTRAINT "live_events_best_of_check" CHECK(best_of in (1, 3)),
	CONSTRAINT "live_events_rounds_check" CHECK(rounds between 1 and 10),
	CONSTRAINT "live_events_top_cut_check" CHECK(top_cut in (0, 2, 4, 8)),
	CONSTRAINT "live_events_stage_check" CHECK(stage in ('swiss', 'top_cut', 'locked'))
);
--> statement-breakpoint
CREATE TABLE `live_matches` (
	`id` text PRIMARY KEY NOT NULL,
	`tournament_id` text NOT NULL,
	`stage` text NOT NULL,
	`round` integer NOT NULL,
	`table_no` integer,
	`player_a` text NOT NULL,
	`player_b` text,
	`result` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`player_a`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`player_b`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`tournament_id`,`stage`,`round`) REFERENCES `live_rounds`(`tournament_id`,`stage`,`round`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `live_matches_player_a_idx` ON `live_matches` (`tournament_id`,`stage`,`round`,`player_a`);--> statement-breakpoint
CREATE UNIQUE INDEX `live_matches_player_b_idx` ON `live_matches` (`tournament_id`,`stage`,`round`,`player_b`);--> statement-breakpoint
CREATE UNIQUE INDEX `live_matches_table_idx` ON `live_matches` (`tournament_id`,`stage`,`round`,`table_no`);--> statement-breakpoint
CREATE INDEX `live_matches_a_user_idx` ON `live_matches` (`player_a`);--> statement-breakpoint
CREATE INDEX `live_matches_b_user_idx` ON `live_matches` (`player_b`);--> statement-breakpoint
CREATE TABLE `live_players` (
	`tournament_id` text NOT NULL,
	`user_id` text NOT NULL,
	`dropped` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`tournament_id`, `user_id`),
	FOREIGN KEY (`tournament_id`) REFERENCES `live_events`(`tournament_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `live_players_user_id_idx` ON `live_players` (`user_id`);--> statement-breakpoint
CREATE TABLE `live_rounds` (
	`tournament_id` text NOT NULL,
	`stage` text NOT NULL,
	`round` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`attempt` integer DEFAULT 1 NOT NULL,
	`ends_at` integer,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`tournament_id`, `stage`, `round`),
	FOREIGN KEY (`tournament_id`) REFERENCES `live_events`(`tournament_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "live_rounds_stage_check" CHECK(stage in ('swiss', 'top_cut')),
	CONSTRAINT "live_rounds_status_check" CHECK(status in ('draft', 'published'))
);
--> statement-breakpoint
CREATE TABLE `live_staff` (
	`tournament_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`tournament_id`, `user_id`),
	FOREIGN KEY (`tournament_id`) REFERENCES `tournaments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `live_staff_user_id_idx` ON `live_staff` (`user_id`);