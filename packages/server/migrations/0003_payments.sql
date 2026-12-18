ALTER TABLE `orders`
  ADD COLUMN `payment_method` ENUM('cash', 'card', 'other') NULL AFTER `total_cents`,
  ADD COLUMN `paid_at` TIMESTAMP NULL AFTER `payment_method`;

CREATE INDEX `idx_orders_business_paid` ON `orders` (`business_id`, `paid_at`);
