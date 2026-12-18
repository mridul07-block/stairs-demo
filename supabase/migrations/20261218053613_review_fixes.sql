ALTER TABLE "credit_entry" DROP CONSTRAINT "credit_entry_actor_staff_id_staff_id_fk";
--> statement-breakpoint
ALTER TABLE "audit_event" DROP CONSTRAINT "audit_event_actor_staff_id_staff_id_fk";
--> statement-breakpoint
ALTER TABLE "audit_event" DROP CONSTRAINT "audit_event_viewing_as_staff_id_staff_id_fk";
--> statement-breakpoint
-- The two "unique" lines come first: the links below point at them.
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_with_package" UNIQUE("id","client_package_id");--> statement-breakpoint
ALTER TABLE "client_package" ADD CONSTRAINT "client_package_of_client" UNIQUE("id","client_id");--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_own_package_fk" FOREIGN KEY ("client_package_id","client_id") REFERENCES "public"."client_package"("id","client_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_entry" ADD CONSTRAINT "credit_entry_visit_package_fk" FOREIGN KEY ("appointment_id","client_package_id") REFERENCES "public"."appointment"("id","client_package_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_entry" ADD CONSTRAINT "credit_entry_actor_staff_id_staff_id_fk" FOREIGN KEY ("actor_staff_id") REFERENCES "public"."staff"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_actor_staff_id_staff_id_fk" FOREIGN KEY ("actor_staff_id") REFERENCES "public"."staff"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_viewing_as_staff_id_staff_id_fk" FOREIGN KEY ("viewing_as_staff_id") REFERENCES "public"."staff"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointment_service_idx" ON "appointment" USING btree ("service_id");--> statement-breakpoint
CREATE INDEX "client_package_type_idx" ON "client_package" USING btree ("package_type_id");--> statement-breakpoint
CREATE INDEX "credit_entry_appointment_idx" ON "credit_entry" USING btree ("appointment_id");--> statement-breakpoint
CREATE INDEX "credit_entry_service_idx" ON "credit_entry" USING btree ("service_id");--> statement-breakpoint
CREATE INDEX "ad_day_date_idx" ON "ad_day" USING btree ("date_start");--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_price" CHECK ("appointment"."price_paise" >= 0);--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_cancel_time" CHECK (("appointment"."status" = 'cancelled') = ("appointment"."cancelled_at" is not null));--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_arrive_time" CHECK ("appointment"."status" not in ('arrived', 'in_session', 'done') or "appointment"."arrived_at" is not null);--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_finish_time" CHECK ("appointment"."status" <> 'done' or "appointment"."finished_at" is not null);--> statement-breakpoint
ALTER TABLE "fee" ADD CONSTRAINT "fee_settled" CHECK (("fee"."status" = 'due') = ("fee"."settled_at" is null));--> statement-breakpoint
ALTER TABLE "ad_day" ADD CONSTRAINT "ad_day_not_negative" CHECK ("ad_day"."spend_paise" >= 0 and "ad_day"."impressions" >= 0 and "ad_day"."clicks" >= 0 and "ad_day"."conversations_started" >= 0);--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_unread" CHECK ("conversation"."unread" >= 0);