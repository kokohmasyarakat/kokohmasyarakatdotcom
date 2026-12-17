-- Results entered before placements existed put everyone below the top 8 at place 9, so 0003 made
-- them all "Top 16" (more than the 8 the band holds, which blocked saving those results). Where a
-- tournament has more than 8, they become plain participants. Top 16 is worth 0 in those tournaments.
UPDATE `results` SET `placement` = 'none'
WHERE `placement` = 'top16'
  AND `tournament_id` IN (SELECT `tournament_id` FROM `results` WHERE `placement` = 'top16' GROUP BY `tournament_id` HAVING count(*) > 8);
--> statement-breakpoint
-- Keep only the two tiebreakers the rules define (most 1st places, best single finish), in order.
UPDATE `series` SET `tiebreakers` = (
  SELECT coalesce(json_group_array(`value`), '[]') FROM json_each(`series`.`tiebreakers`) WHERE `value` IN ('most_wins', 'best_single_finish')
);
