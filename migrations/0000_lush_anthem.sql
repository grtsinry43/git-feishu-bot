CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`event_type` text NOT NULL,
	`actor_username` text,
	`actor_email` text,
	`targets` text NOT NULL,
	`repo_name` text,
	`repo_url` text,
	`payload` text NOT NULL,
	`timestamp` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `silence_rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`feishu_openid` text NOT NULL,
	`rule_type` text NOT NULL,
	`rule_value` text NOT NULL,
	`expires_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_mapping` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`git_username` text NOT NULL,
	`git_email` text,
	`git_source` text NOT NULL,
	`feishu_openid` text NOT NULL,
	`feishu_name` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_git_user_source` ON `user_mapping` (`git_username`,`git_source`);