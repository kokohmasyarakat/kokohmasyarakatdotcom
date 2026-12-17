ALTER TABLE `results` ADD `placement` text;--> statement-breakpoint
ALTER TABLE `series` ADD `season` text;--> statement-breakpoint
ALTER TABLE `sponsors` ADD `level` text DEFAULT 'sponsor' NOT NULL;--> statement-breakpoint
ALTER TABLE `sponsors` ADD `weight` integer DEFAULT 2 NOT NULL;--> statement-breakpoint
UPDATE `series` SET `season` = CAST(`season_year` AS text) WHERE `season_year` IS NOT NULL;--> statement-breakpoint
UPDATE `results` SET `placement` = CASE WHEN `place` = 1 THEN 'champion' WHEN `place` = 2 THEN 'runnerUp' WHEN `place` <= 4 THEN 'top4' WHEN `place` <= 8 THEN 'top8' WHEN `place` <= 16 THEN 'top16' ELSE 'none' END;
