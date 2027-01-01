CREATE TABLE `assistant_images` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`turn_id` integer NOT NULL,
	`type` text NOT NULL,
	`content` blob NOT NULL,
	CONSTRAINT `fk_assistant_images_turn_id_assistant_turns_id_fk` FOREIGN KEY (`turn_id`) REFERENCES `assistant_turns`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `builder_images` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`turn_id` integer NOT NULL,
	`type` text NOT NULL,
	`content` blob NOT NULL,
	CONSTRAINT `fk_builder_images_turn_id_builder_turns_id_fk` FOREIGN KEY (`turn_id`) REFERENCES `builder_turns`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `assistant_turns` ADD `thinking` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `builder_turns` ADD `thinking` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_assistant_images_turn` ON `assistant_images` (`turn_id`);--> statement-breakpoint
CREATE INDEX `idx_builder_images_turn` ON `builder_images` (`turn_id`);