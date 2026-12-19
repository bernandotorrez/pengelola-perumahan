
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "ai_check_settings": {
                  Row: {
                    "enabled": boolean,"estate_id": string,"key_hint": string | null,"model": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "enabled"?: boolean,"estate_id": string,"key_hint"?: string | null,"model"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "enabled"?: boolean,"estate_id"?: string,"key_hint"?: string | null,"model"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_check_settings_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: true
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"announcement_reads": {
                  Row: {
                    "announcement_id": string,"estate_id": string,"read_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "announcement_id": string,"estate_id": string,"read_at"?: string,"user_id": string
                  }
                  Update: {
                    "announcement_id"?: string,"estate_id"?: string,"read_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcement_reads_announcement_id_fkey"
      columns: ["announcement_id"]
isOneToOne: false
      referencedRelation: "announcements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcement_reads_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"announcements": {
                  Row: {
                    "attachment_paths": (string)[],"audience_block_ids": (string)[],"audience_roles": (Database["public"]['Enums']["app_role"])[],"audience_rt_ids": (string)[],"audience_type": Database["public"]['Enums']["audience_type"],"author_id": string,"body_md": string,"category": Database["public"]['Enums']["announcement_category"],"created_at": string,"estate_id": string,"expires_at": string | null,"id": string,"is_pinned": boolean,"pinned_at": string | null,"publish_at": string | null,"published_at": string | null,"send_push": boolean,"status": Database["public"]['Enums']["publish_status"],"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attachment_paths"?: (string)[],"audience_block_ids"?: (string)[],"audience_roles"?: (Database["public"]['Enums']["app_role"])[],"audience_rt_ids"?: (string)[],"audience_type"?: Database["public"]['Enums']["audience_type"],"author_id"?: string,"body_md": string,"category"?: Database["public"]['Enums']["announcement_category"],"created_at"?: string,"estate_id": string,"expires_at"?: string | null,"id"?: string,"is_pinned"?: boolean,"pinned_at"?: string | null,"publish_at"?: string | null,"published_at"?: string | null,"send_push"?: boolean,"status"?: Database["public"]['Enums']["publish_status"],"title": string,"updated_at"?: string
                  }
                  Update: {
                    "attachment_paths"?: (string)[],"audience_block_ids"?: (string)[],"audience_roles"?: (Database["public"]['Enums']["app_role"])[],"audience_rt_ids"?: (string)[],"audience_type"?: Database["public"]['Enums']["audience_type"],"author_id"?: string,"body_md"?: string,"category"?: Database["public"]['Enums']["announcement_category"],"created_at"?: string,"estate_id"?: string,"expires_at"?: string | null,"id"?: string,"is_pinned"?: boolean,"pinned_at"?: string | null,"publish_at"?: string | null,"published_at"?: string | null,"send_push"?: boolean,"status"?: Database["public"]['Enums']["publish_status"],"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcements_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"app_config": {
                  Row: {
                    "key": string,"updated_at": string,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updated_at"?: string,"value": NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"approval_requests": {
                  Row: {
                    "amount": number,"created_at": string,"decided_at": string | null,"estate_id": string,"id": string,"level_done": number,"reason": string | null,"ref_id": string,"ref_table": string,"requested_by": string,"status": string,"subject": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number,"created_at"?: string,"decided_at"?: string | null,"estate_id": string,"id"?: string,"level_done"?: number,"reason"?: string | null,"ref_id": string,"ref_table": string,"requested_by": string,"status"?: string,"subject": string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"decided_at"?: string | null,"estate_id"?: string,"id"?: string,"level_done"?: number,"reason"?: string | null,"ref_id"?: string,"ref_table"?: string,"requested_by"?: string,"status"?: string,"subject"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "approval_requests_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"approval_rules": {
                  Row: {
                    "amount_from": number,"amount_to": number | null,"approver_estate_role_id": string | null,"approver_role": Database["public"]['Enums']["app_role"] | null,"created_at": string,"estate_id": string,"id": string,"level": number,"subject": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_from": number,"amount_to"?: number | null,"approver_estate_role_id"?: string | null,"approver_role"?: Database["public"]['Enums']["app_role"] | null,"created_at"?: string,"estate_id": string,"id"?: string,"level": number,"subject": string
                  }
                  Update: {
                    "amount_from"?: number,"amount_to"?: number | null,"approver_estate_role_id"?: string | null,"approver_role"?: Database["public"]['Enums']["app_role"] | null,"created_at"?: string,"estate_id"?: string,"id"?: string,"level"?: number,"subject"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "approval_rules_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "approval_rules_estate_role_fk"
      columns: ["approver_estate_role_id","estate_id"]
isOneToOne: false
      referencedRelation: "estate_roles"
      referencedColumns: ["id","estate_id"]
    }
                  ]
                },"approval_steps": {
                  Row: {
                    "approver_estate_role_id": string | null,"approver_role": Database["public"]['Enums']["app_role"] | null,"decided_at": string,"decided_by": string,"decision": string,"estate_id": string,"id": string,"level": number,"reason": string | null,"ref_id": string,"ref_table": string,"subject": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approver_estate_role_id"?: string | null,"approver_role"?: Database["public"]['Enums']["app_role"] | null,"decided_at"?: string,"decided_by": string,"decision": string,"estate_id": string,"id"?: string,"level": number,"reason"?: string | null,"ref_id": string,"ref_table": string,"subject": string
                  }
                  Update: {
                    "approver_estate_role_id"?: string | null,"approver_role"?: Database["public"]['Enums']["app_role"] | null,"decided_at"?: string,"decided_by"?: string,"decision"?: string,"estate_id"?: string,"id"?: string,"level"?: number,"reason"?: string | null,"ref_id"?: string,"ref_table"?: string,"subject"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "approval_steps_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"asset_loans": {
                  Row: {
                    "approval_level": number,"asset_id": string,"borrower_id": string,"created_at": string,"decided_at": string | null,"decided_by": string | null,"end_at": string,"estate_id": string,"event_id": string | null,"handover_at": string | null,"handover_by": string | null,"handover_condition": Database["public"]['Enums']["asset_condition"] | null,"handover_photo_paths": (string)[],"id": string,"notes": string | null,"purpose": string,"quantity": number,"received_by": string | null,"rejection_reason": string | null,"return_condition": Database["public"]['Enums']["asset_condition"] | null,"return_photo_paths": (string)[],"returned_at": string | null,"start_at": string,"status": Database["public"]['Enums']["loan_status"],"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approval_level"?: number,"asset_id": string,"borrower_id": string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"end_at": string,"estate_id": string,"event_id"?: string | null,"handover_at"?: string | null,"handover_by"?: string | null,"handover_condition"?: Database["public"]['Enums']["asset_condition"] | null,"handover_photo_paths"?: (string)[],"id"?: string,"notes"?: string | null,"purpose": string,"quantity"?: number,"received_by"?: string | null,"rejection_reason"?: string | null,"return_condition"?: Database["public"]['Enums']["asset_condition"] | null,"return_photo_paths"?: (string)[],"returned_at"?: string | null,"start_at": string,"status"?: Database["public"]['Enums']["loan_status"],"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "approval_level"?: number,"asset_id"?: string,"borrower_id"?: string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"end_at"?: string,"estate_id"?: string,"event_id"?: string | null,"handover_at"?: string | null,"handover_by"?: string | null,"handover_condition"?: Database["public"]['Enums']["asset_condition"] | null,"handover_photo_paths"?: (string)[],"id"?: string,"notes"?: string | null,"purpose"?: string,"quantity"?: number,"received_by"?: string | null,"rejection_reason"?: string | null,"return_condition"?: Database["public"]['Enums']["asset_condition"] | null,"return_photo_paths"?: (string)[],"returned_at"?: string | null,"start_at"?: string,"status"?: Database["public"]['Enums']["loan_status"],"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "asset_loans_estate_id_asset_id_fkey"
      columns: ["estate_id","asset_id"]
isOneToOne: false
      referencedRelation: "assets"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "asset_loans_estate_id_event_id_fkey"
      columns: ["estate_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "asset_loans_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "asset_loans_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"assets": {
                  Row: {
                    "category": string | null,"condition": Database["public"]['Enums']["asset_condition"],"created_at": string,"deposit": number,"description": string | null,"estate_id": string,"id": string,"is_active": boolean,"is_borrowable": boolean,"kind": Database["public"]['Enums']["asset_kind"],"max_days": number,"name": string,"photo_paths": (string)[],"pic_user_id": string | null,"rental_fee": number,"requires_approval": boolean,"storage_location": string | null,"total_quantity": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string | null,"condition"?: Database["public"]['Enums']["asset_condition"],"created_at"?: string,"deposit"?: number,"description"?: string | null,"estate_id": string,"id"?: string,"is_active"?: boolean,"is_borrowable"?: boolean,"kind": Database["public"]['Enums']["asset_kind"],"max_days"?: number,"name": string,"photo_paths"?: (string)[],"pic_user_id"?: string | null,"rental_fee"?: number,"requires_approval"?: boolean,"storage_location"?: string | null,"total_quantity"?: number,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string | null,"condition"?: Database["public"]['Enums']["asset_condition"],"created_at"?: string,"deposit"?: number,"description"?: string | null,"estate_id"?: string,"id"?: string,"is_active"?: boolean,"is_borrowable"?: boolean,"kind"?: Database["public"]['Enums']["asset_kind"],"max_days"?: number,"name"?: string,"photo_paths"?: (string)[],"pic_user_id"?: string | null,"rental_fee"?: number,"requires_approval"?: boolean,"storage_location"?: string | null,"total_quantity"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assets_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"estate_id": string | null,"id": number,"new_data": Json | null,"old_data": Json | null,"record_id": string | null,"table_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"estate_id"?: string | null,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"record_id"?: string | null,"table_name"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"estate_id"?: string | null,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"record_id"?: string | null,"table_name"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"bill_installment_plans": {
                  Row: {
                    "bill_id": string,"cancelled_reason": string | null,"created_at": string,"created_by": string | null,"estate_id": string,"id": string,"installment_count": number | null,"mode": string,"status": string,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bill_id": string,"cancelled_reason"?: string | null,"created_at"?: string,"created_by"?: string | null,"estate_id": string,"id"?: string,"installment_count"?: number | null,"mode": string,"status"?: string,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "bill_id"?: string,"cancelled_reason"?: string | null,"created_at"?: string,"created_by"?: string | null,"estate_id"?: string,"id"?: string,"installment_count"?: number | null,"mode"?: string,"status"?: string,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bill_installment_plans_bill_id_fkey"
      columns: ["bill_id"]
isOneToOne: false
      referencedRelation: "bills"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bill_installment_plans_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bill_installment_plans_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"bill_items": {
                  Row: {
                    "amount": number,"bill_id": string,"component_id": string,"created_at": string,"estate_id": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"bill_id": string,"component_id": string,"created_at"?: string,"estate_id": string,"id"?: string,"name": string
                  }
                  Update: {
                    "amount"?: number,"bill_id"?: string,"component_id"?: string,"created_at"?: string,"estate_id"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bill_items_bill_id_fkey"
      columns: ["bill_id"]
isOneToOne: false
      referencedRelation: "bills"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bill_items_component_id_fkey"
      columns: ["component_id"]
isOneToOne: false
      referencedRelation: "billing_components"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bill_items_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"billing_components": {
                  Row: {
                    "code": string,"created_at": string,"estate_id": string,"id": string,"is_active": boolean,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"estate_id": string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"estate_id"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "billing_components_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"billing_rates": {
                  Row: {
                    "amount": number,"bill_type": Database["public"]['Enums']["bill_type"],"component_id": string,"created_at": string,"created_by": string | null,"effective_from": string,"estate_id": string,"id": string,"note": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"bill_type"?: Database["public"]['Enums']["bill_type"],"component_id": string,"created_at"?: string,"created_by"?: string | null,"effective_from": string,"estate_id": string,"id"?: string,"note"?: string | null
                  }
                  Update: {
                    "amount"?: number,"bill_type"?: Database["public"]['Enums']["bill_type"],"component_id"?: string,"created_at"?: string,"created_by"?: string | null,"effective_from"?: string,"estate_id"?: string,"id"?: string,"note"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "billing_rates_component_id_fkey"
      columns: ["component_id"]
isOneToOne: false
      referencedRelation: "billing_components"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "billing_rates_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"bills": {
                  Row: {
                    "ad_id": string | null,"amount": number,"asset_loan_id": string | null,"bill_type": Database["public"]['Enums']["bill_type"],"block_id": string,"cancelled_reason": string | null,"created_at": string,"description": string | null,"due_date": string,"estate_id": string,"id": string,"is_advance": boolean,"levy_id": string | null,"paid_amount": number,"paid_at": string | null,"period": string | null,"rt_id": string,"status": Database["public"]['Enums']["bill_status"],"unit_id": string,"updated_at": string,"waive_approved_by": string | null,"waived_by": string | null,"waived_reason": string | null,"waiver_level": number
                  }
                  ComputedFields: never
                  Insert: {
                    "ad_id"?: string | null,"amount": number,"asset_loan_id"?: string | null,"bill_type": Database["public"]['Enums']["bill_type"],"block_id": string,"cancelled_reason"?: string | null,"created_at"?: string,"description"?: string | null,"due_date": string,"estate_id": string,"id"?: string,"is_advance"?: boolean,"levy_id"?: string | null,"paid_amount"?: number,"paid_at"?: string | null,"period"?: string | null,"rt_id": string,"status"?: Database["public"]['Enums']["bill_status"],"unit_id": string,"updated_at"?: string,"waive_approved_by"?: string | null,"waived_by"?: string | null,"waived_reason"?: string | null,"waiver_level"?: number
                  }
                  Update: {
                    "ad_id"?: string | null,"amount"?: number,"asset_loan_id"?: string | null,"bill_type"?: Database["public"]['Enums']["bill_type"],"block_id"?: string,"cancelled_reason"?: string | null,"created_at"?: string,"description"?: string | null,"due_date"?: string,"estate_id"?: string,"id"?: string,"is_advance"?: boolean,"levy_id"?: string | null,"paid_amount"?: number,"paid_at"?: string | null,"period"?: string | null,"rt_id"?: string,"status"?: Database["public"]['Enums']["bill_status"],"unit_id"?: string,"updated_at"?: string,"waive_approved_by"?: string | null,"waived_by"?: string | null,"waived_reason"?: string | null,"waiver_level"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "bills_ad_id_fkey"
      columns: ["ad_id"]
isOneToOne: false
      referencedRelation: "business_ads"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bills_asset_loan_fk"
      columns: ["estate_id","asset_loan_id"]
isOneToOne: false
      referencedRelation: "asset_loans"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "bills_block_id_fkey"
      columns: ["block_id"]
isOneToOne: false
      referencedRelation: "blocks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bills_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bills_levy_id_fkey"
      columns: ["levy_id"]
isOneToOne: false
      referencedRelation: "levies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bills_rt_id_fkey"
      columns: ["rt_id"]
isOneToOne: false
      referencedRelation: "rts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bills_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"blocks": {
                  Row: {
                    "code": string,"created_at": string,"estate_id": string,"id": string,"map_image_path": string | null,"name": string | null,"rt_id": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"estate_id": string,"id"?: string,"map_image_path"?: string | null,"name"?: string | null,"rt_id": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"estate_id"?: string,"id"?: string,"map_image_path"?: string | null,"name"?: string | null,"rt_id"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "blocks_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "blocks_rt_id_fkey"
      columns: ["rt_id"]
isOneToOne: false
      referencedRelation: "rts"
      referencedColumns: ["id"]
    }
                  ]
                },"business_ads": {
                  Row: {
                    "bill_id": string | null,"body": string,"business_id": string,"created_at": string,"days": number,"ends_on": string | null,"estate_id": string,"id": string,"image_path": string | null,"owner_id": string,"price_per_day": number,"push_price": number,"pushed_at": string | null,"rejection_reason": string | null,"requested_start": string,"reviewed_at": string | null,"reviewed_by": string | null,"starts_on": string | null,"status": string,"title": string,"total_amount": number | null,"updated_at": string,"with_push": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "bill_id"?: string | null,"body": string,"business_id": string,"created_at"?: string,"days": number,"ends_on"?: string | null,"estate_id": string,"id"?: string,"image_path"?: string | null,"owner_id": string,"price_per_day"?: number,"push_price"?: number,"pushed_at"?: string | null,"rejection_reason"?: string | null,"requested_start": string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"starts_on"?: string | null,"status"?: string,"title": string,"total_amount"?: number | null,"updated_at"?: string,"with_push"?: boolean
                  }
                  Update: {
                    "bill_id"?: string | null,"body"?: string,"business_id"?: string,"created_at"?: string,"days"?: number,"ends_on"?: string | null,"estate_id"?: string,"id"?: string,"image_path"?: string | null,"owner_id"?: string,"price_per_day"?: number,"push_price"?: number,"pushed_at"?: string | null,"rejection_reason"?: string | null,"requested_start"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"starts_on"?: string | null,"status"?: string,"title"?: string,"total_amount"?: number | null,"updated_at"?: string,"with_push"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_ads_bill_fk"
      columns: ["bill_id"]
isOneToOne: false
      referencedRelation: "bills"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "business_ads_estate_id_business_id_fkey"
      columns: ["estate_id","business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "business_ads_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"business_products": {
                  Row: {
                    "business_id": string,"created_at": string,"description": string | null,"estate_id": string,"id": string,"is_available": boolean,"name": string,"photo_path": string | null,"price": number | null,"price_is_starting": boolean,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"description"?: string | null,"estate_id": string,"id"?: string,"is_available"?: boolean,"name": string,"photo_path"?: string | null,"price"?: number | null,"price_is_starting"?: boolean,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"description"?: string | null,"estate_id"?: string,"id"?: string,"is_available"?: boolean,"name"?: string,"photo_path"?: string | null,"price"?: number | null,"price_is_starting"?: boolean,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_products_estate_id_business_id_fkey"
      columns: ["estate_id","business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "business_products_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"businesses": {
                  Row: {
                    "category": Database["public"]['Enums']["business_category"],"created_at": string,"delivers": boolean,"description": string | null,"estate_id": string,"id": string,"instagram": string | null,"logo_path": string | null,"name": string,"open_hours": string | null,"owner_id": string,"photo_paths": (string)[],"rejection_reason": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"search": unknown,"status": Database["public"]['Enums']["business_status"],"unit_id": string,"updated_at": string,"whatsapp": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": Database["public"]['Enums']["business_category"],"created_at"?: string,"delivers"?: boolean,"description"?: string | null,"estate_id": string,"id"?: string,"instagram"?: string | null,"logo_path"?: string | null,"name": string,"open_hours"?: string | null,"owner_id": string,"photo_paths"?: (string)[],"rejection_reason"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"search"?: never,"status"?: Database["public"]['Enums']["business_status"],"unit_id": string,"updated_at"?: string,"whatsapp": string
                  }
                  Update: {
                    "category"?: Database["public"]['Enums']["business_category"],"created_at"?: string,"delivers"?: boolean,"description"?: string | null,"estate_id"?: string,"id"?: string,"instagram"?: string | null,"logo_path"?: string | null,"name"?: string,"open_hours"?: string | null,"owner_id"?: string,"photo_paths"?: (string)[],"rejection_reason"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"search"?: never,"status"?: Database["public"]['Enums']["business_status"],"unit_id"?: string,"updated_at"?: string,"whatsapp"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "businesses_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "businesses_estate_id_unit_id_fkey"
      columns: ["estate_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["estate_id","id"]
    }
                  ]
                },"cash_accounts": {
                  Row: {
                    "account_holder": string | null,"account_number": string | null,"bank_name": string | null,"created_at": string,"estate_id": string,"id": string,"is_active": boolean,"is_payment_destination": boolean,"name": string,"opening_balance": number,"opening_date": string,"type": Database["public"]['Enums']["cash_account_type"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_holder"?: string | null,"account_number"?: string | null,"bank_name"?: string | null,"created_at"?: string,"estate_id": string,"id"?: string,"is_active"?: boolean,"is_payment_destination"?: boolean,"name": string,"opening_balance"?: number,"opening_date": string,"type": Database["public"]['Enums']["cash_account_type"],"updated_at"?: string
                  }
                  Update: {
                    "account_holder"?: string | null,"account_number"?: string | null,"bank_name"?: string | null,"created_at"?: string,"estate_id"?: string,"id"?: string,"is_active"?: boolean,"is_payment_destination"?: boolean,"name"?: string,"opening_balance"?: number,"opening_date"?: string,"type"?: Database["public"]['Enums']["cash_account_type"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_accounts_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"cash_categories": {
                  Row: {
                    "code": string | null,"direction": Database["public"]['Enums']["cash_direction"],"estate_id": string,"id": string,"is_active": boolean,"is_system": boolean,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code"?: string | null,"direction": Database["public"]['Enums']["cash_direction"],"estate_id": string,"id"?: string,"is_active"?: boolean,"is_system"?: boolean,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "code"?: string | null,"direction"?: Database["public"]['Enums']["cash_direction"],"estate_id"?: string,"id"?: string,"is_active"?: boolean,"is_system"?: boolean,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_categories_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"cash_transactions": {
                  Row: {
                    "amount": number,"approval_level": number,"approved_at": string | null,"approved_by": string | null,"attachment_paths": (string)[],"cash_account_id": string,"category_id": string,"created_at": string,"created_by": string | null,"description": string,"direction": Database["public"]['Enums']["cash_direction"],"estate_id": string,"id": string,"is_reclassification": boolean,"maintenance_ticket_id": string | null,"payment_id": string | null,"status": Database["public"]['Enums']["cash_tx_status"],"trx_date": string,"updated_at": string,"vendor_id": string | null,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"approval_level"?: number,"approved_at"?: string | null,"approved_by"?: string | null,"attachment_paths"?: (string)[],"cash_account_id": string,"category_id": string,"created_at"?: string,"created_by"?: string | null,"description": string,"direction": Database["public"]['Enums']["cash_direction"],"estate_id": string,"id"?: string,"is_reclassification"?: boolean,"maintenance_ticket_id"?: string | null,"payment_id"?: string | null,"status"?: Database["public"]['Enums']["cash_tx_status"],"trx_date": string,"updated_at"?: string,"vendor_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "amount"?: number,"approval_level"?: number,"approved_at"?: string | null,"approved_by"?: string | null,"attachment_paths"?: (string)[],"cash_account_id"?: string,"category_id"?: string,"created_at"?: string,"created_by"?: string | null,"description"?: string,"direction"?: Database["public"]['Enums']["cash_direction"],"estate_id"?: string,"id"?: string,"is_reclassification"?: boolean,"maintenance_ticket_id"?: string | null,"payment_id"?: string | null,"status"?: Database["public"]['Enums']["cash_tx_status"],"trx_date"?: string,"updated_at"?: string,"vendor_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_transactions_cash_account_id_fkey"
      columns: ["cash_account_id"]
isOneToOne: false
      referencedRelation: "cash_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_transactions_cash_account_id_fkey"
      columns: ["cash_account_id"]
isOneToOne: false
      referencedRelation: "v_cash_balances"
      referencedColumns: ["cash_account_id"]
    },{
      foreignKeyName: "cash_transactions_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "cash_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_transactions_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_transactions_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_tx_ticket_fk"
      columns: ["maintenance_ticket_id"]
isOneToOne: false
      referencedRelation: "maintenance_tickets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_tx_vendor_fk"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["id"]
    }
                  ]
                },"cctv_cameras": {
                  Row: {
                    "app_link": string | null,"block_id": string | null,"channel_no": number | null,"created_at": string,"device_serial": string | null,"estate_id": string,"id": string,"is_active": boolean,"location_text": string | null,"name": string,"sort_order": number,"stream_gateway": string | null,"stream_host": string | null,"stream_mode": string | null,"stream_name": string | null,"stream_path": string | null,"stream_port": number | null,"stream_url": string | null,"thumbnail_path": string | null,"updated_at": string,"visibility": Database["public"]['Enums']["camera_visibility"],"web_link": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "app_link"?: string | null,"block_id"?: string | null,"channel_no"?: number | null,"created_at"?: string,"device_serial"?: string | null,"estate_id": string,"id"?: string,"is_active"?: boolean,"location_text"?: string | null,"name": string,"sort_order"?: number,"stream_gateway"?: string | null,"stream_host"?: string | null,"stream_mode"?: string | null,"stream_name"?: string | null,"stream_path"?: string | null,"stream_port"?: number | null,"stream_url"?: string | null,"thumbnail_path"?: string | null,"updated_at"?: string,"visibility"?: Database["public"]['Enums']["camera_visibility"],"web_link"?: string | null
                  }
                  Update: {
                    "app_link"?: string | null,"block_id"?: string | null,"channel_no"?: number | null,"created_at"?: string,"device_serial"?: string | null,"estate_id"?: string,"id"?: string,"is_active"?: boolean,"location_text"?: string | null,"name"?: string,"sort_order"?: number,"stream_gateway"?: string | null,"stream_host"?: string | null,"stream_mode"?: string | null,"stream_name"?: string | null,"stream_path"?: string | null,"stream_port"?: number | null,"stream_url"?: string | null,"thumbnail_path"?: string | null,"updated_at"?: string,"visibility"?: Database["public"]['Enums']["camera_visibility"],"web_link"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "cctv_cameras_estate_id_block_id_fkey"
      columns: ["estate_id","block_id"]
isOneToOne: false
      referencedRelation: "blocks"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "cctv_cameras_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"club_members": {
                  Row: {
                    "club_id": string,"estate_id": string,"joined_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "club_id": string,"estate_id": string,"joined_at"?: string,"user_id": string
                  }
                  Update: {
                    "club_id"?: string,"estate_id"?: string,"joined_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "club_members_estate_id_club_id_fkey"
      columns: ["estate_id","club_id"]
isOneToOne: false
      referencedRelation: "clubs"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "club_members_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"clubs": {
                  Row: {
                    "created_at": string,"created_by": string | null,"description": string | null,"estate_id": string,"id": string,"is_active": boolean,"name": string,"sport": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"description"?: string | null,"estate_id": string,"id"?: string,"is_active"?: boolean,"name": string,"sport"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"description"?: string | null,"estate_id"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sport"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clubs_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"data_export_logs": {
                  Row: {
                    "actor_id": string,"created_at": string,"estate_id": string,"id": number,"kind": string,"row_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"created_at"?: string,"estate_id": string,"id"?: never,"kind": string,"row_count": number
                  }
                  Update: {
                    "actor_id"?: string,"created_at"?: string,"estate_id"?: string,"id"?: never,"kind"?: string,"row_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "data_export_logs_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"device_tokens": {
                  Row: {
                    "app_version": string | null,"created_at": string,"disabled_at": string | null,"estate_id": string | null,"id": string,"last_seen_at": string,"platform": Database["public"]['Enums']["device_platform"],"token": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_version"?: string | null,"created_at"?: string,"disabled_at"?: string | null,"estate_id"?: string | null,"id"?: string,"last_seen_at"?: string,"platform": Database["public"]['Enums']["device_platform"],"token": string,"user_id": string
                  }
                  Update: {
                    "app_version"?: string | null,"created_at"?: string,"disabled_at"?: string | null,"estate_id"?: string | null,"id"?: string,"last_seen_at"?: string,"platform"?: Database["public"]['Enums']["device_platform"],"token"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "device_tokens_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"document_folders": {
                  Row: {
                    "created_at": string,"default_access": Database["public"]['Enums']["doc_access_level"],"estate_id": string,"id": string,"name": string,"parent_id": string | null,"sort_order": number,"system_code": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"default_access"?: Database["public"]['Enums']["doc_access_level"],"estate_id": string,"id"?: string,"name": string,"parent_id"?: string | null,"sort_order"?: number,"system_code"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"default_access"?: Database["public"]['Enums']["doc_access_level"],"estate_id"?: string,"id"?: string,"name"?: string,"parent_id"?: string | null,"sort_order"?: number,"system_code"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_folders_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_folders_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "document_folders"
      referencedColumns: ["id"]
    }
                  ]
                },"document_versions": {
                  Row: {
                    "created_at": string,"document_id": string,"estate_id": string,"file_name": string | null,"file_path": string,"id": string,"mime_type": string,"note": string | null,"size_bytes": number,"uploaded_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"document_id": string,"estate_id": string,"file_name"?: string | null,"file_path": string,"id"?: string,"mime_type": string,"note"?: string | null,"size_bytes": number,"uploaded_by"?: string | null,"version": number
                  }
                  Update: {
                    "created_at"?: string,"document_id"?: string,"estate_id"?: string,"file_name"?: string | null,"file_path"?: string,"id"?: string,"mime_type"?: string,"note"?: string | null,"size_bytes"?: number,"uploaded_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_versions_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_versions_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "access_level": Database["public"]['Enums']["doc_access_level"],"access_roles": (Database["public"]['Enums']["app_role"])[],"archived_at": string | null,"created_at": string,"current_version": number,"description": string | null,"doc_date": string | null,"estate_id": string,"file_name": string | null,"file_path": string,"folder_id": string,"id": string,"mime_type": string,"search": unknown,"size_bytes": number,"tags": (string)[],"title": string,"updated_at": string,"uploaded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "access_level": Database["public"]['Enums']["doc_access_level"],"access_roles"?: (Database["public"]['Enums']["app_role"])[],"archived_at"?: string | null,"created_at"?: string,"current_version"?: number,"description"?: string | null,"doc_date"?: string | null,"estate_id": string,"file_name"?: string | null,"file_path": string,"folder_id": string,"id"?: string,"mime_type": string,"search"?: unknown,"size_bytes": number,"tags"?: (string)[],"title": string,"updated_at"?: string,"uploaded_by"?: string | null
                  }
                  Update: {
                    "access_level"?: Database["public"]['Enums']["doc_access_level"],"access_roles"?: (Database["public"]['Enums']["app_role"])[],"archived_at"?: string | null,"created_at"?: string,"current_version"?: number,"description"?: string | null,"doc_date"?: string | null,"estate_id"?: string,"file_name"?: string | null,"file_path"?: string,"folder_id"?: string,"id"?: string,"mime_type"?: string,"search"?: unknown,"size_bytes"?: number,"tags"?: (string)[],"title"?: string,"updated_at"?: string,"uploaded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_folder_id_fkey"
      columns: ["folder_id"]
isOneToOne: false
      referencedRelation: "document_folders"
      referencedColumns: ["id"]
    }
                  ]
                },"estate_page_denies": {
                  Row: {
                    "created_at": string,"created_by": string | null,"estate_id": string,"id": string,"path": string,"role": Database["public"]['Enums']["app_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"estate_id": string,"id"?: string,"path": string,"role": Database["public"]['Enums']["app_role"]
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"estate_id"?: string,"id"?: string,"path"?: string,"role"?: Database["public"]['Enums']["app_role"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "estate_page_denies_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"estate_role_assignments": {
                  Row: {
                    "assigned_at": string,"assigned_by": string | null,"estate_id": string,"estate_role_id": string,"id": string,"rt_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_at"?: string,"assigned_by"?: string | null,"estate_id": string,"estate_role_id": string,"id"?: string,"rt_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "assigned_at"?: string,"assigned_by"?: string | null,"estate_id"?: string,"estate_role_id"?: string,"id"?: string,"rt_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "estate_role_assignments_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "estate_role_assignments_estate_role_id_estate_id_fkey"
      columns: ["estate_role_id","estate_id"]
isOneToOne: false
      referencedRelation: "estate_roles"
      referencedColumns: ["id","estate_id"]
    },{
      foreignKeyName: "estate_role_assignments_rt_id_fkey"
      columns: ["rt_id"]
isOneToOne: false
      referencedRelation: "rts"
      referencedColumns: ["id"]
    }
                  ]
                },"estate_roles": {
                  Row: {
                    "base_roles": (Database["public"]['Enums']["app_role"])[],"created_at": string,"created_by": string | null,"description": string | null,"estate_id": string,"id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_roles": (Database["public"]['Enums']["app_role"])[],"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"estate_id": string,"id"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "base_roles"?: (Database["public"]['Enums']["app_role"])[],"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"estate_id"?: string,"id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "estate_roles_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"estate_settings": {
                  Row: {
                    "ad_enabled": boolean,"ad_max_concurrent": number,"ad_max_days": number,"ad_min_days": number,"ad_payment_due_days": number,"ad_price_per_day": number,"ad_push_price": number,"default_payment_cash_account_id": string | null,"estate_id": string,"expense_approval_threshold": number,"installment_max_count": number,"installment_min_amount": number,"installments_enabled": boolean,"ipl_auto_issue": boolean,"ipl_due_day": number,"ipl_issue_day": number,"ipl_payment_cash_account_id": string | null,"late_fee_amount": number,"late_fee_enabled": boolean,"levy_payment_cash_account_id": string | null,"panic_escalation_seconds": number,"panic_max_per_hour": number,"panic_neighbor_delay_seconds": number,"privacy_policy_version": string,"role_labels": NonNullable<Json>,"security_post_phone": string | null,"unique_code_enabled": boolean,"updated_at": string,"visitor_host_timeout_seconds": number,"voting_right": Database["public"]['Enums']["voting_right"]
                  }
                  ComputedFields: never
                  Insert: {
                    "ad_enabled"?: boolean,"ad_max_concurrent"?: number,"ad_max_days"?: number,"ad_min_days"?: number,"ad_payment_due_days"?: number,"ad_price_per_day"?: number,"ad_push_price"?: number,"default_payment_cash_account_id"?: string | null,"estate_id": string,"expense_approval_threshold"?: number,"installment_max_count"?: number,"installment_min_amount"?: number,"installments_enabled"?: boolean,"ipl_auto_issue"?: boolean,"ipl_due_day"?: number,"ipl_issue_day"?: number,"ipl_payment_cash_account_id"?: string | null,"late_fee_amount"?: number,"late_fee_enabled"?: boolean,"levy_payment_cash_account_id"?: string | null,"panic_escalation_seconds"?: number,"panic_max_per_hour"?: number,"panic_neighbor_delay_seconds"?: number,"privacy_policy_version"?: string,"role_labels"?: NonNullable<Json>,"security_post_phone"?: string | null,"unique_code_enabled"?: boolean,"updated_at"?: string,"visitor_host_timeout_seconds"?: number,"voting_right"?: Database["public"]['Enums']["voting_right"]
                  }
                  Update: {
                    "ad_enabled"?: boolean,"ad_max_concurrent"?: number,"ad_max_days"?: number,"ad_min_days"?: number,"ad_payment_due_days"?: number,"ad_price_per_day"?: number,"ad_push_price"?: number,"default_payment_cash_account_id"?: string | null,"estate_id"?: string,"expense_approval_threshold"?: number,"installment_max_count"?: number,"installment_min_amount"?: number,"installments_enabled"?: boolean,"ipl_auto_issue"?: boolean,"ipl_due_day"?: number,"ipl_issue_day"?: number,"ipl_payment_cash_account_id"?: string | null,"late_fee_amount"?: number,"late_fee_enabled"?: boolean,"levy_payment_cash_account_id"?: string | null,"panic_escalation_seconds"?: number,"panic_max_per_hour"?: number,"panic_neighbor_delay_seconds"?: number,"privacy_policy_version"?: string,"role_labels"?: NonNullable<Json>,"security_post_phone"?: string | null,"unique_code_enabled"?: boolean,"updated_at"?: string,"visitor_host_timeout_seconds"?: number,"voting_right"?: Database["public"]['Enums']["voting_right"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "estate_settings_cash_fk"
      columns: ["default_payment_cash_account_id"]
isOneToOne: false
      referencedRelation: "cash_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "estate_settings_cash_fk"
      columns: ["default_payment_cash_account_id"]
isOneToOne: false
      referencedRelation: "v_cash_balances"
      referencedColumns: ["cash_account_id"]
    },{
      foreignKeyName: "estate_settings_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: true
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "estate_settings_ipl_payment_cash_account_id_fkey"
      columns: ["ipl_payment_cash_account_id"]
isOneToOne: false
      referencedRelation: "cash_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "estate_settings_ipl_payment_cash_account_id_fkey"
      columns: ["ipl_payment_cash_account_id"]
isOneToOne: false
      referencedRelation: "v_cash_balances"
      referencedColumns: ["cash_account_id"]
    },{
      foreignKeyName: "estate_settings_levy_payment_cash_account_id_fkey"
      columns: ["levy_payment_cash_account_id"]
isOneToOne: false
      referencedRelation: "cash_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "estate_settings_levy_payment_cash_account_id_fkey"
      columns: ["levy_payment_cash_account_id"]
isOneToOne: false
      referencedRelation: "v_cash_balances"
      referencedColumns: ["cash_account_id"]
    }
                  ]
                },"estates": {
                  Row: {
                    "address": string | null,"city": string | null,"created_at": string,"deactivated_at": string | null,"id": string,"is_active": boolean,"logo_path": string | null,"max_homes": number | null,"name": string,"short_code": string,"slug": string,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"city"?: string | null,"created_at"?: string,"deactivated_at"?: string | null,"id"?: string,"is_active"?: boolean,"logo_path"?: string | null,"max_homes"?: number | null,"name": string,"short_code": string,"slug": string,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"city"?: string | null,"created_at"?: string,"deactivated_at"?: string | null,"id"?: string,"is_active"?: boolean,"logo_path"?: string | null,"max_homes"?: number | null,"name"?: string,"short_code"?: string,"slug"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"event_attendees": {
                  Row: {
                    "attended": boolean | null,"checked_in_at": string | null,"estate_id": string,"event_id": string,"invited": boolean,"rsvp": Database["public"]['Enums']["rsvp_status"] | null,"rsvp_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attended"?: boolean | null,"checked_in_at"?: string | null,"estate_id": string,"event_id": string,"invited"?: boolean,"rsvp"?: Database["public"]['Enums']["rsvp_status"] | null,"rsvp_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "attended"?: boolean | null,"checked_in_at"?: string | null,"estate_id"?: string,"event_id"?: string,"invited"?: boolean,"rsvp"?: Database["public"]['Enums']["rsvp_status"] | null,"rsvp_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_attendees_estate_id_event_id_fkey"
      columns: ["estate_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "event_attendees_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"event_series": {
                  Row: {
                    "audience_roles": (Database["public"]['Enums']["app_role"])[],"audience_rt_ids": (string)[],"audience_type": Database["public"]['Enums']["audience_type"],"by_weekday": (number)[] | null,"capacity": number | null,"category": Database["public"]['Enums']["event_category"],"club_id": string | null,"created_at": string,"created_by": string | null,"day_of_month": number | null,"description_md": string | null,"duration_minutes": number,"estate_id": string,"frequency": Database["public"]['Enums']["series_frequency"],"generated_until": string | null,"id": string,"is_active": boolean,"kind": Database["public"]['Enums']["event_kind"],"location": string | null,"poster_path": string | null,"rsvp_enabled": boolean,"start_time": string,"starts_on": string,"title": string,"until_date": string | null,"updated_at": string,"week_of_month": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "audience_roles"?: (Database["public"]['Enums']["app_role"])[],"audience_rt_ids"?: (string)[],"audience_type"?: Database["public"]['Enums']["audience_type"],"by_weekday"?: (number)[] | null,"capacity"?: number | null,"category": Database["public"]['Enums']["event_category"],"club_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"day_of_month"?: number | null,"description_md"?: string | null,"duration_minutes": number,"estate_id": string,"frequency": Database["public"]['Enums']["series_frequency"],"generated_until"?: string | null,"id"?: string,"is_active"?: boolean,"kind": Database["public"]['Enums']["event_kind"],"location"?: string | null,"poster_path"?: string | null,"rsvp_enabled"?: boolean,"start_time": string,"starts_on": string,"title": string,"until_date"?: string | null,"updated_at"?: string,"week_of_month"?: number | null
                  }
                  Update: {
                    "audience_roles"?: (Database["public"]['Enums']["app_role"])[],"audience_rt_ids"?: (string)[],"audience_type"?: Database["public"]['Enums']["audience_type"],"by_weekday"?: (number)[] | null,"capacity"?: number | null,"category"?: Database["public"]['Enums']["event_category"],"club_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"day_of_month"?: number | null,"description_md"?: string | null,"duration_minutes"?: number,"estate_id"?: string,"frequency"?: Database["public"]['Enums']["series_frequency"],"generated_until"?: string | null,"id"?: string,"is_active"?: boolean,"kind"?: Database["public"]['Enums']["event_kind"],"location"?: string | null,"poster_path"?: string | null,"rsvp_enabled"?: boolean,"start_time"?: string,"starts_on"?: string,"title"?: string,"until_date"?: string | null,"updated_at"?: string,"week_of_month"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_series_club_fk"
      columns: ["estate_id","club_id"]
isOneToOne: false
      referencedRelation: "clubs"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "event_series_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "agenda": NonNullable<Json>,"audience_roles": (Database["public"]['Enums']["app_role"])[],"audience_rt_ids": (string)[],"audience_type": Database["public"]['Enums']["audience_type"],"cancel_reason": string | null,"capacity": number | null,"category": Database["public"]['Enums']["event_category"],"club_id": string | null,"created_at": string,"created_by": string | null,"description_md": string | null,"end_at": string,"estate_id": string,"id": string,"kind": Database["public"]['Enums']["event_kind"],"location": string | null,"online_url": string | null,"poster_path": string | null,"rsvp_enabled": boolean,"series_id": string | null,"start_at": string,"status": Database["public"]['Enums']["event_status"],"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agenda"?: NonNullable<Json>,"audience_roles"?: (Database["public"]['Enums']["app_role"])[],"audience_rt_ids"?: (string)[],"audience_type"?: Database["public"]['Enums']["audience_type"],"cancel_reason"?: string | null,"capacity"?: number | null,"category": Database["public"]['Enums']["event_category"],"club_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description_md"?: string | null,"end_at": string,"estate_id": string,"id"?: string,"kind": Database["public"]['Enums']["event_kind"],"location"?: string | null,"online_url"?: string | null,"poster_path"?: string | null,"rsvp_enabled"?: boolean,"series_id"?: string | null,"start_at": string,"status"?: Database["public"]['Enums']["event_status"],"title": string,"updated_at"?: string
                  }
                  Update: {
                    "agenda"?: NonNullable<Json>,"audience_roles"?: (Database["public"]['Enums']["app_role"])[],"audience_rt_ids"?: (string)[],"audience_type"?: Database["public"]['Enums']["audience_type"],"cancel_reason"?: string | null,"capacity"?: number | null,"category"?: Database["public"]['Enums']["event_category"],"club_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description_md"?: string | null,"end_at"?: string,"estate_id"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["event_kind"],"location"?: string | null,"online_url"?: string | null,"poster_path"?: string | null,"rsvp_enabled"?: boolean,"series_id"?: string | null,"start_at"?: string,"status"?: Database["public"]['Enums']["event_status"],"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_club_fk"
      columns: ["estate_id","club_id"]
isOneToOne: false
      referencedRelation: "clubs"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "events_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_estate_id_series_id_fkey"
      columns: ["estate_id","series_id"]
isOneToOne: false
      referencedRelation: "event_series"
      referencedColumns: ["estate_id","id"]
    }
                  ]
                },"facilities": {
                  Row: {
                    "block_id": string | null,"condition": Database["public"]['Enums']["facility_condition"],"created_at": string,"estate_id": string,"id": string,"is_active": boolean,"location_text": string | null,"name": string,"notes": string | null,"photo_paths": (string)[],"type": Database["public"]['Enums']["facility_type"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "block_id"?: string | null,"condition"?: Database["public"]['Enums']["facility_condition"],"created_at"?: string,"estate_id": string,"id"?: string,"is_active"?: boolean,"location_text"?: string | null,"name": string,"notes"?: string | null,"photo_paths"?: (string)[],"type": Database["public"]['Enums']["facility_type"],"updated_at"?: string
                  }
                  Update: {
                    "block_id"?: string | null,"condition"?: Database["public"]['Enums']["facility_condition"],"created_at"?: string,"estate_id"?: string,"id"?: string,"is_active"?: boolean,"location_text"?: string | null,"name"?: string,"notes"?: string | null,"photo_paths"?: (string)[],"type"?: Database["public"]['Enums']["facility_type"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "facilities_block_id_fkey"
      columns: ["block_id"]
isOneToOne: false
      referencedRelation: "blocks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "facilities_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"finance_periods": {
                  Row: {
                    "closed_at": string,"closed_by": string,"estate_id": string,"id": string,"period": string,"report_document_id": string | null,"summary": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "closed_at"?: string,"closed_by": string,"estate_id": string,"id"?: string,"period": string,"report_document_id"?: string | null,"summary": NonNullable<Json>
                  }
                  Update: {
                    "closed_at"?: string,"closed_by"?: string,"estate_id"?: string,"id"?: string,"period"?: string,"report_document_id"?: string | null,"summary"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "finance_periods_doc_fk"
      columns: ["report_document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "finance_periods_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"household_invites": {
                  Row: {
                    "created_at": string,"created_by": string | null,"estate_id": string,"expires_at": string,"household_id": string,"id": string,"resident_id": string,"revoked_at": string | null,"token_hash": string,"used_at": string | null,"used_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"estate_id": string,"expires_at"?: string,"household_id": string,"id"?: string,"resident_id": string,"revoked_at"?: string | null,"token_hash": string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"estate_id"?: string,"expires_at"?: string,"household_id"?: string,"id"?: string,"resident_id"?: string,"revoked_at"?: string | null,"token_hash"?: string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_invites_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "household_invites_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "household_invites_resident_id_fkey"
      columns: ["resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    }
                  ]
                },"households": {
                  Row: {
                    "created_at": string,"estate_id": string,"head_resident_id": string | null,"id": string,"kk_number_masked": string | null,"move_in_date": string | null,"move_out_date": string | null,"occupancy": Database["public"]['Enums']["household_occupancy"],"rejection_reason": string | null,"rt_id": string,"status": Database["public"]['Enums']["household_status"],"submitted_by": string | null,"unit_id": string,"updated_at": string,"verified_at": string | null,"verified_by": string | null,"voting_delegate_resident_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"estate_id": string,"head_resident_id"?: string | null,"id"?: string,"kk_number_masked"?: string | null,"move_in_date"?: string | null,"move_out_date"?: string | null,"occupancy": Database["public"]['Enums']["household_occupancy"],"rejection_reason"?: string | null,"rt_id": string,"status"?: Database["public"]['Enums']["household_status"],"submitted_by"?: string | null,"unit_id": string,"updated_at"?: string,"verified_at"?: string | null,"verified_by"?: string | null,"voting_delegate_resident_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"estate_id"?: string,"head_resident_id"?: string | null,"id"?: string,"kk_number_masked"?: string | null,"move_in_date"?: string | null,"move_out_date"?: string | null,"occupancy"?: Database["public"]['Enums']["household_occupancy"],"rejection_reason"?: string | null,"rt_id"?: string,"status"?: Database["public"]['Enums']["household_status"],"submitted_by"?: string | null,"unit_id"?: string,"updated_at"?: string,"verified_at"?: string | null,"verified_by"?: string | null,"voting_delegate_resident_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "households_delegate_fk"
      columns: ["voting_delegate_resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "households_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "households_head_fk"
      columns: ["head_resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "households_rt_id_fkey"
      columns: ["rt_id"]
isOneToOne: false
      referencedRelation: "rts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "households_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"invite_attempts": {
                  Row: {
                    "attempted_at": string,"id": number,"ip": unknown,"success": boolean,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempted_at"?: string,"id"?: never,"ip"?: unknown,"success": boolean,"user_id"?: string | null
                  }
                  Update: {
                    "attempted_at"?: string,"id"?: never,"ip"?: unknown,"success"?: boolean,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"job_runs": {
                  Row: {
                    "error": string | null,"estate_id": string | null,"finished_at": string | null,"id": number,"job_name": string,"rows_affected": number | null,"started_at": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "error"?: string | null,"estate_id"?: string | null,"finished_at"?: string | null,"id"?: never,"job_name": string,"rows_affected"?: number | null,"started_at"?: string,"status"?: string
                  }
                  Update: {
                    "error"?: string | null,"estate_id"?: string | null,"finished_at"?: string | null,"id"?: never,"job_name"?: string,"rows_affected"?: number | null,"started_at"?: string,"status"?: string
                  }
                  Relationships: [
                    
                  ]
                },"levies": {
                  Row: {
                    "amount": number,"audience_rt_ids": (string)[] | null,"cash_account_id": string | null,"created_at": string,"created_by": string | null,"description": string | null,"due_date": string,"estate_id": string,"id": string,"name": string,"status": Database["public"]['Enums']["publish_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"audience_rt_ids"?: (string)[] | null,"cash_account_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"due_date": string,"estate_id": string,"id"?: string,"name": string,"status"?: Database["public"]['Enums']["publish_status"],"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"audience_rt_ids"?: (string)[] | null,"cash_account_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"due_date"?: string,"estate_id"?: string,"id"?: string,"name"?: string,"status"?: Database["public"]['Enums']["publish_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "levies_cash_account_id_fkey"
      columns: ["cash_account_id"]
isOneToOne: false
      referencedRelation: "cash_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "levies_cash_account_id_fkey"
      columns: ["cash_account_id"]
isOneToOne: false
      referencedRelation: "v_cash_balances"
      referencedColumns: ["cash_account_id"]
    },{
      foreignKeyName: "levies_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"maintenance_schedules": {
                  Row: {
                    "assignee_id": string | null,"created_at": string,"estate_id": string,"facility_id": string,"id": string,"interval": Database["public"]['Enums']["maintenance_interval"],"is_active": boolean,"lead_days": number,"next_due_date": string,"title": string,"updated_at": string,"vendor_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_id"?: string | null,"created_at"?: string,"estate_id": string,"facility_id": string,"id"?: string,"interval": Database["public"]['Enums']["maintenance_interval"],"is_active"?: boolean,"lead_days"?: number,"next_due_date": string,"title": string,"updated_at"?: string,"vendor_id"?: string | null
                  }
                  Update: {
                    "assignee_id"?: string | null,"created_at"?: string,"estate_id"?: string,"facility_id"?: string,"id"?: string,"interval"?: Database["public"]['Enums']["maintenance_interval"],"is_active"?: boolean,"lead_days"?: number,"next_due_date"?: string,"title"?: string,"updated_at"?: string,"vendor_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_schedules_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_schedules_facility_id_fkey"
      columns: ["facility_id"]
isOneToOne: false
      referencedRelation: "facilities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_schedules_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["id"]
    }
                  ]
                },"maintenance_tickets": {
                  Row: {
                    "actual_cost": number | null,"after_photo_paths": (string)[],"assignee_id": string | null,"before_photo_paths": (string)[],"completed_at": string | null,"completion_note": string | null,"cost_estimate": number | null,"created_at": string,"created_by": string | null,"description": string | null,"estate_id": string,"facility_id": string | null,"id": string,"priority": Database["public"]['Enums']["ticket_priority"],"schedule_id": string | null,"scheduled_at": string | null,"started_at": string | null,"status": Database["public"]['Enums']["ticket_status"],"title": string,"updated_at": string,"vendor_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actual_cost"?: number | null,"after_photo_paths"?: (string)[],"assignee_id"?: string | null,"before_photo_paths"?: (string)[],"completed_at"?: string | null,"completion_note"?: string | null,"cost_estimate"?: number | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"estate_id": string,"facility_id"?: string | null,"id"?: string,"priority"?: Database["public"]['Enums']["ticket_priority"],"schedule_id"?: string | null,"scheduled_at"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["ticket_status"],"title": string,"updated_at"?: string,"vendor_id"?: string | null
                  }
                  Update: {
                    "actual_cost"?: number | null,"after_photo_paths"?: (string)[],"assignee_id"?: string | null,"before_photo_paths"?: (string)[],"completed_at"?: string | null,"completion_note"?: string | null,"cost_estimate"?: number | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"estate_id"?: string,"facility_id"?: string | null,"id"?: string,"priority"?: Database["public"]['Enums']["ticket_priority"],"schedule_id"?: string | null,"scheduled_at"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["ticket_status"],"title"?: string,"updated_at"?: string,"vendor_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_tickets_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_tickets_facility_id_fkey"
      columns: ["facility_id"]
isOneToOne: false
      referencedRelation: "facilities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_tickets_schedule_id_fkey"
      columns: ["schedule_id"]
isOneToOne: false
      referencedRelation: "maintenance_schedules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_tickets_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["id"]
    }
                  ]
                },"meeting_action_items": {
                  Row: {
                    "assignee_id": string | null,"created_at": string,"done_at": string | null,"due_date": string | null,"estate_id": string,"event_id": string,"id": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_id"?: string | null,"created_at"?: string,"done_at"?: string | null,"due_date"?: string | null,"estate_id": string,"event_id": string,"id"?: string,"title": string
                  }
                  Update: {
                    "assignee_id"?: string | null,"created_at"?: string,"done_at"?: string | null,"due_date"?: string | null,"estate_id"?: string,"event_id"?: string,"id"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meeting_action_items_estate_id_event_id_fkey"
      columns: ["estate_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "meeting_action_items_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"meeting_attachments": {
                  Row: {
                    "created_at": string,"created_by": string,"estate_id": string,"event_id": string,"file_path": string,"id": string,"label": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"estate_id": string,"event_id": string,"file_path": string,"id"?: string,"label": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"estate_id"?: string,"event_id"?: string,"file_path"?: string,"id"?: string,"label"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meeting_attachments_estate_id_event_id_fkey"
      columns: ["estate_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "meeting_attachments_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"meeting_minutes": {
                  Row: {
                    "created_at": string,"decisions": NonNullable<Json>,"document_id": string | null,"estate_id": string,"event_id": string,"published_at": string | null,"published_by": string | null,"summary_md": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decisions"?: NonNullable<Json>,"document_id"?: string | null,"estate_id": string,"event_id": string,"published_at"?: string | null,"published_by"?: string | null,"summary_md"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"decisions"?: NonNullable<Json>,"document_id"?: string | null,"estate_id"?: string,"event_id"?: string,"published_at"?: string | null,"published_by"?: string | null,"summary_md"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meeting_minutes_document_id_fkey"
      columns: ["document_id"]
isOneToOne: true
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "meeting_minutes_estate_id_event_id_fkey"
      columns: ["estate_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "meeting_minutes_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_preferences": {
                  Row: {
                    "category": string,"push_enabled": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"push_enabled"?: boolean,"user_id": string
                  }
                  Update: {
                    "category"?: string,"push_enabled"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notifications": {
                  Row: {
                    "body": string,"category": string,"created_at": string,"data": NonNullable<Json>,"estate_id": string,"id": string,"link": string | null,"priority": string,"push_error": string | null,"push_requested": boolean,"push_sent_at": string | null,"read_at": string | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"category": string,"created_at"?: string,"data"?: NonNullable<Json>,"estate_id": string,"id"?: string,"link"?: string | null,"priority"?: string,"push_error"?: string | null,"push_requested"?: boolean,"push_sent_at"?: string | null,"read_at"?: string | null,"title": string,"user_id": string
                  }
                  Update: {
                    "body"?: string,"category"?: string,"created_at"?: string,"data"?: NonNullable<Json>,"estate_id"?: string,"id"?: string,"link"?: string | null,"priority"?: string,"push_error"?: string | null,"push_requested"?: boolean,"push_sent_at"?: string | null,"read_at"?: string | null,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"number_sequences": {
                  Row: {
                    "estate_id": string,"last_value": number,"scope": string
                  }
                  ComputedFields: never
                  Insert: {
                    "estate_id": string,"last_value"?: number,"scope": string
                  }
                  Update: {
                    "estate_id"?: string,"last_value"?: number,"scope"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "number_sequences_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"panic_event_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"estate_id": string,"id": string,"note": string | null,"panic_event_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"estate_id": string,"id"?: string,"note"?: string | null,"panic_event_id": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"estate_id"?: string,"id"?: string,"note"?: string | null,"panic_event_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "panic_event_logs_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "panic_event_logs_estate_id_panic_event_id_fkey"
      columns: ["estate_id","panic_event_id"]
isOneToOne: false
      referencedRelation: "panic_events"
      referencedColumns: ["estate_id","id"]
    }
                  ]
                },"panic_events": {
                  Row: {
                    "accuracy_m": number | null,"acknowledged_at": string | null,"acknowledged_by": string | null,"block_id": string,"cancel_reason": string | null,"cancel_window_ends_at": string,"cancelled_at": string | null,"created_at": string,"escalated_at": string | null,"estate_id": string,"id": string,"lat": number | null,"lng": number | null,"neighbors_notified_at": string | null,"resolution_note": string | null,"resolved_at": string | null,"resolved_by": string | null,"rt_id": string,"status": Database["public"]['Enums']["panic_status"],"triggered_at": string,"triggered_by": string,"type": Database["public"]['Enums']["panic_type"],"unit_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy_m"?: number | null,"acknowledged_at"?: string | null,"acknowledged_by"?: string | null,"block_id": string,"cancel_reason"?: string | null,"cancel_window_ends_at": string,"cancelled_at"?: string | null,"created_at"?: string,"escalated_at"?: string | null,"estate_id": string,"id"?: string,"lat"?: number | null,"lng"?: number | null,"neighbors_notified_at"?: string | null,"resolution_note"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"rt_id": string,"status"?: Database["public"]['Enums']["panic_status"],"triggered_at"?: string,"triggered_by": string,"type"?: Database["public"]['Enums']["panic_type"],"unit_id": string
                  }
                  Update: {
                    "accuracy_m"?: number | null,"acknowledged_at"?: string | null,"acknowledged_by"?: string | null,"block_id"?: string,"cancel_reason"?: string | null,"cancel_window_ends_at"?: string,"cancelled_at"?: string | null,"created_at"?: string,"escalated_at"?: string | null,"estate_id"?: string,"id"?: string,"lat"?: number | null,"lng"?: number | null,"neighbors_notified_at"?: string | null,"resolution_note"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"rt_id"?: string,"status"?: Database["public"]['Enums']["panic_status"],"triggered_at"?: string,"triggered_by"?: string,"type"?: Database["public"]['Enums']["panic_type"],"unit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "panic_events_block_id_fkey"
      columns: ["block_id"]
isOneToOne: false
      referencedRelation: "blocks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "panic_events_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "panic_events_rt_id_fkey"
      columns: ["rt_id"]
isOneToOne: false
      referencedRelation: "rts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "panic_events_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"panic_recipients": {
                  Row: {
                    "estate_id": string,"id": string,"notified_at": string,"panic_event_id": string,"push_error": string | null,"push_sent_count": number,"seen_at": string | null,"stage": Database["public"]['Enums']["panic_stage"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "estate_id": string,"id"?: string,"notified_at"?: string,"panic_event_id": string,"push_error"?: string | null,"push_sent_count"?: number,"seen_at"?: string | null,"stage": Database["public"]['Enums']["panic_stage"],"user_id": string
                  }
                  Update: {
                    "estate_id"?: string,"id"?: string,"notified_at"?: string,"panic_event_id"?: string,"push_error"?: string | null,"push_sent_count"?: number,"seen_at"?: string | null,"stage"?: Database["public"]['Enums']["panic_stage"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "panic_recipients_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "panic_recipients_estate_id_panic_event_id_fkey"
      columns: ["estate_id","panic_event_id"]
isOneToOne: false
      referencedRelation: "panic_events"
      referencedColumns: ["estate_id","id"]
    }
                  ]
                },"payment_allocations": {
                  Row: {
                    "amount": number,"bill_id": string,"estate_id": string,"id": string,"payment_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"bill_id": string,"estate_id": string,"id"?: string,"payment_id": string
                  }
                  Update: {
                    "amount"?: number,"bill_id"?: string,"estate_id"?: string,"id"?: string,"payment_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_allocations_bill_id_fkey"
      columns: ["bill_id"]
isOneToOne: false
      referencedRelation: "bills"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_allocations_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_allocations_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_gateway_events": {
                  Row: {
                    "error": string | null,"estate_id": string | null,"id": string,"payload": NonNullable<Json>,"payment_id": string | null,"processed_at": string | null,"provider": string,"provider_event_id": string,"received_at": string,"signature_valid": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "error"?: string | null,"estate_id"?: string | null,"id"?: string,"payload": NonNullable<Json>,"payment_id"?: string | null,"processed_at"?: string | null,"provider": string,"provider_event_id": string,"received_at"?: string,"signature_valid": boolean
                  }
                  Update: {
                    "error"?: string | null,"estate_id"?: string | null,"id"?: string,"payload"?: NonNullable<Json>,"payment_id"?: string | null,"processed_at"?: string | null,"provider"?: string,"provider_event_id"?: string,"received_at"?: string,"signature_valid"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_gateway_events_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_gateway_events_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_proof_checks": {
                  Row: {
                    "attempts": number,"checked_at": string | null,"created_at": string,"estate_id": string,"id": string,"locked_at": string | null,"model": string | null,"next_attempt_at": string,"payment_id": string,"reason": string | null,"result": Json | null,"status": string,"usage": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"checked_at"?: string | null,"created_at"?: string,"estate_id": string,"id"?: string,"locked_at"?: string | null,"model"?: string | null,"next_attempt_at"?: string,"payment_id": string,"reason"?: string | null,"result"?: Json | null,"status"?: string,"usage"?: Json | null
                  }
                  Update: {
                    "attempts"?: number,"checked_at"?: string | null,"created_at"?: string,"estate_id"?: string,"id"?: string,"locked_at"?: string | null,"model"?: string | null,"next_attempt_at"?: string,"payment_id"?: string,"reason"?: string | null,"result"?: Json | null,"status"?: string,"usage"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_proof_checks_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_proof_checks_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: true
      referencedRelation: "payments"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount": number,"cash_account_id": string | null,"created_at": string,"estate_id": string,"gateway_provider": string | null,"gateway_ref": string | null,"id": string,"method": Database["public"]['Enums']["payment_method"],"note": string | null,"proof_paths": (string)[],"rejection_reason": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"rt_id": string,"sender_bank": string | null,"status": Database["public"]['Enums']["payment_status"],"submitted_by": string | null,"transfer_date": string | null,"unique_code": number | null,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"cash_account_id"?: string | null,"created_at"?: string,"estate_id": string,"gateway_provider"?: string | null,"gateway_ref"?: string | null,"id"?: string,"method": Database["public"]['Enums']["payment_method"],"note"?: string | null,"proof_paths"?: (string)[],"rejection_reason"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"rt_id": string,"sender_bank"?: string | null,"status"?: Database["public"]['Enums']["payment_status"],"submitted_by"?: string | null,"transfer_date"?: string | null,"unique_code"?: number | null,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"cash_account_id"?: string | null,"created_at"?: string,"estate_id"?: string,"gateway_provider"?: string | null,"gateway_ref"?: string | null,"id"?: string,"method"?: Database["public"]['Enums']["payment_method"],"note"?: string | null,"proof_paths"?: (string)[],"rejection_reason"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"rt_id"?: string,"sender_bank"?: string | null,"status"?: Database["public"]['Enums']["payment_status"],"submitted_by"?: string | null,"transfer_date"?: string | null,"unique_code"?: number | null,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_cash_account_id_fkey"
      columns: ["cash_account_id"]
isOneToOne: false
      referencedRelation: "cash_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_cash_account_id_fkey"
      columns: ["cash_account_id"]
isOneToOne: false
      referencedRelation: "v_cash_balances"
      referencedColumns: ["cash_account_id"]
    },{
      foreignKeyName: "payments_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_rt_id_fkey"
      columns: ["rt_id"]
isOneToOne: false
      referencedRelation: "rts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_admins": {
                  Row: {
                    "created_at": string,"created_by": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"poll_ballots": {
                  Row: {
                    "id": string,"option_id": string,"poll_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"option_id": string,"poll_id": string
                  }
                  Update: {
                    "id"?: string,"option_id"?: string,"poll_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "poll_ballots_poll_id_fkey"
      columns: ["poll_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "poll_ballots_poll_id_option_id_fkey"
      columns: ["poll_id","option_id"]
isOneToOne: false
      referencedRelation: "poll_options"
      referencedColumns: ["poll_id","id"]
    }
                  ]
                },"poll_comment_flags": {
                  Row: {
                    "comment_id": string,"created_at": string,"estate_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comment_id": string,"created_at"?: string,"estate_id": string,"user_id": string
                  }
                  Update: {
                    "comment_id"?: string,"created_at"?: string,"estate_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "poll_comment_flags_comment_id_fkey"
      columns: ["comment_id"]
isOneToOne: false
      referencedRelation: "poll_comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "poll_comment_flags_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"poll_comments": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"estate_id": string,"flag_count": number,"hidden_by": string | null,"hidden_reason": string | null,"id": string,"is_hidden": boolean,"parent_id": string | null,"poll_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"created_at"?: string,"estate_id": string,"flag_count"?: number,"hidden_by"?: string | null,"hidden_reason"?: string | null,"id"?: string,"is_hidden"?: boolean,"parent_id"?: string | null,"poll_id": string
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"estate_id"?: string,"flag_count"?: number,"hidden_by"?: string | null,"hidden_reason"?: string | null,"id"?: string,"is_hidden"?: boolean,"parent_id"?: string | null,"poll_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "poll_comments_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "poll_comments_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "poll_comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "poll_comments_poll_id_fkey"
      columns: ["poll_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["id"]
    }
                  ]
                },"poll_eligible_units": {
                  Row: {
                    "estate_id": string,"poll_id": string,"unit_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "estate_id": string,"poll_id": string,"unit_id": string
                  }
                  Update: {
                    "estate_id"?: string,"poll_id"?: string,"unit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "poll_eligible_units_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "poll_eligible_units_poll_id_fkey"
      columns: ["poll_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "poll_eligible_units_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"poll_options": {
                  Row: {
                    "estate_id": string,"id": string,"label": string,"poll_id": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "estate_id": string,"id"?: string,"label": string,"poll_id": string,"sort_order": number
                  }
                  Update: {
                    "estate_id"?: string,"id"?: string,"label"?: string,"poll_id"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "poll_options_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "poll_options_poll_id_fkey"
      columns: ["poll_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["id"]
    }
                  ]
                },"poll_voters": {
                  Row: {
                    "estate_id": string,"poll_id": string,"unit_id": string,"voted_by": string,"voted_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "estate_id": string,"poll_id": string,"unit_id": string,"voted_by": string,"voted_on"?: string
                  }
                  Update: {
                    "estate_id"?: string,"poll_id"?: string,"unit_id"?: string,"voted_by"?: string,"voted_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "poll_voters_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "poll_voters_poll_id_fkey"
      columns: ["poll_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "poll_voters_poll_id_unit_id_fkey"
      columns: ["poll_id","unit_id"]
isOneToOne: true
      referencedRelation: "poll_eligible_units"
      referencedColumns: ["poll_id","unit_id"]
    },{
      foreignKeyName: "poll_voters_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"polls": {
                  Row: {
                    "audience_rt_ids": (string)[],"auto_open": boolean,"cancel_reason": string | null,"close_reason": string | null,"closes_at": string,"created_at": string,"created_by": string | null,"description_md": string | null,"eligible_unit_count": number | null,"estate_id": string,"event_id": string | null,"id": string,"max_choices": number,"opens_at": string,"quorum_percent": number,"results_visibility": Database["public"]['Enums']["results_visibility"],"status": Database["public"]['Enums']["poll_status"],"title": string,"type": Database["public"]['Enums']["poll_type"],"updated_at": string,"voting_right_at_open": Database["public"]['Enums']["voting_right"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "audience_rt_ids"?: (string)[],"auto_open"?: boolean,"cancel_reason"?: string | null,"close_reason"?: string | null,"closes_at": string,"created_at"?: string,"created_by"?: string | null,"description_md"?: string | null,"eligible_unit_count"?: number | null,"estate_id": string,"event_id"?: string | null,"id"?: string,"max_choices"?: number,"opens_at": string,"quorum_percent"?: number,"results_visibility"?: Database["public"]['Enums']["results_visibility"],"status"?: Database["public"]['Enums']["poll_status"],"title": string,"type": Database["public"]['Enums']["poll_type"],"updated_at"?: string,"voting_right_at_open"?: Database["public"]['Enums']["voting_right"] | null
                  }
                  Update: {
                    "audience_rt_ids"?: (string)[],"auto_open"?: boolean,"cancel_reason"?: string | null,"close_reason"?: string | null,"closes_at"?: string,"created_at"?: string,"created_by"?: string | null,"description_md"?: string | null,"eligible_unit_count"?: number | null,"estate_id"?: string,"event_id"?: string | null,"id"?: string,"max_choices"?: number,"opens_at"?: string,"quorum_percent"?: number,"results_visibility"?: Database["public"]['Enums']["results_visibility"],"status"?: Database["public"]['Enums']["poll_status"],"title"?: string,"type"?: Database["public"]['Enums']["poll_type"],"updated_at"?: string,"voting_right_at_open"?: Database["public"]['Enums']["voting_right"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "polls_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "polls_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "anonymized_at": string | null,"avatar_path": string | null,"claims_version": number,"created_at": string,"estate_id": string | null,"full_name": string,"id": string,"last_seen_at": string | null,"phone": string | null,"privacy_consent_at": string | null,"privacy_consent_version": string | null,"text_scale": number,"theme": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anonymized_at"?: string | null,"avatar_path"?: string | null,"claims_version"?: number,"created_at"?: string,"estate_id"?: string | null,"full_name": string,"id": string,"last_seen_at"?: string | null,"phone"?: string | null,"privacy_consent_at"?: string | null,"privacy_consent_version"?: string | null,"text_scale"?: number,"theme"?: string,"updated_at"?: string
                  }
                  Update: {
                    "anonymized_at"?: string | null,"avatar_path"?: string | null,"claims_version"?: number,"created_at"?: string,"estate_id"?: string | null,"full_name"?: string,"id"?: string,"last_seen_at"?: string | null,"phone"?: string | null,"privacy_consent_at"?: string | null,"privacy_consent_version"?: string | null,"text_scale"?: number,"theme"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"receipts": {
                  Row: {
                    "estate_id": string,"id": string,"issued_at": string,"issued_by": string | null,"number": string,"payment_id": string,"public_code": string,"snapshot": NonNullable<Json>,"unit_id": string,"void_reason": string | null,"voided_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "estate_id": string,"id"?: string,"issued_at"?: string,"issued_by"?: string | null,"number": string,"payment_id": string,"public_code": string,"snapshot": NonNullable<Json>,"unit_id": string,"void_reason"?: string | null,"voided_at"?: string | null
                  }
                  Update: {
                    "estate_id"?: string,"id"?: string,"issued_at"?: string,"issued_by"?: string | null,"number"?: string,"payment_id"?: string,"public_code"?: string,"snapshot"?: NonNullable<Json>,"unit_id"?: string,"void_reason"?: string | null,"voided_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "receipts_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receipts_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: true
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receipts_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"report_comments": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"estate_id": string,"id": string,"is_internal": boolean,"report_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"created_at"?: string,"estate_id": string,"id"?: string,"is_internal"?: boolean,"report_id": string
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"estate_id"?: string,"id"?: string,"is_internal"?: boolean,"report_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "report_comments_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "report_comments_report_id_fkey"
      columns: ["report_id"]
isOneToOne: false
      referencedRelation: "reports"
      referencedColumns: ["id"]
    }
                  ]
                },"report_events": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"estate_id": string,"from_status": Database["public"]['Enums']["report_status"] | null,"id": string,"note": string | null,"report_id": string,"to_status": Database["public"]['Enums']["report_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"estate_id": string,"from_status"?: Database["public"]['Enums']["report_status"] | null,"id"?: string,"note"?: string | null,"report_id": string,"to_status": Database["public"]['Enums']["report_status"]
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"estate_id"?: string,"from_status"?: Database["public"]['Enums']["report_status"] | null,"id"?: string,"note"?: string | null,"report_id"?: string,"to_status"?: Database["public"]['Enums']["report_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "report_events_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "report_events_report_id_fkey"
      columns: ["report_id"]
isOneToOne: false
      referencedRelation: "reports"
      referencedColumns: ["id"]
    }
                  ]
                },"reports": {
                  Row: {
                    "assigned_to": string | null,"category": Database["public"]['Enums']["report_category"],"created_at": string,"description": string,"estate_id": string,"id": string,"location_text": string | null,"maintenance_ticket_id": string | null,"photo_paths": (string)[],"rating": number | null,"rating_comment": string | null,"rejection_reason": string | null,"reporter_id": string,"resolution_note": string | null,"resolved_at": string | null,"rt_id": string | null,"status": Database["public"]['Enums']["report_status"],"title": string,"unit_id": string | null,"updated_at": string,"visibility": Database["public"]['Enums']["content_visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_to"?: string | null,"category": Database["public"]['Enums']["report_category"],"created_at"?: string,"description": string,"estate_id": string,"id"?: string,"location_text"?: string | null,"maintenance_ticket_id"?: string | null,"photo_paths"?: (string)[],"rating"?: number | null,"rating_comment"?: string | null,"rejection_reason"?: string | null,"reporter_id": string,"resolution_note"?: string | null,"resolved_at"?: string | null,"rt_id"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"title": string,"unit_id"?: string | null,"updated_at"?: string,"visibility"?: Database["public"]['Enums']["content_visibility"]
                  }
                  Update: {
                    "assigned_to"?: string | null,"category"?: Database["public"]['Enums']["report_category"],"created_at"?: string,"description"?: string,"estate_id"?: string,"id"?: string,"location_text"?: string | null,"maintenance_ticket_id"?: string | null,"photo_paths"?: (string)[],"rating"?: number | null,"rating_comment"?: string | null,"rejection_reason"?: string | null,"reporter_id"?: string,"resolution_note"?: string | null,"resolved_at"?: string | null,"rt_id"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"title"?: string,"unit_id"?: string | null,"updated_at"?: string,"visibility"?: Database["public"]['Enums']["content_visibility"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_rt_id_fkey"
      columns: ["rt_id"]
isOneToOne: false
      referencedRelation: "rts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_ticket_fk"
      columns: ["maintenance_ticket_id"]
isOneToOne: false
      referencedRelation: "maintenance_tickets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"residents": {
                  Row: {
                    "birth_date": string | null,"created_at": string,"estate_id": string,"full_name": string,"gender": Database["public"]['Enums']["gender"] | null,"household_id": string,"id": string,"is_active": boolean,"joined_at": string | null,"left_at": string | null,"nickname": string | null,"nik_masked": string | null,"occupation": string | null,"phone": string | null,"relationship": Database["public"]['Enums']["relationship"],"religion": string | null,"residency_status": Database["public"]['Enums']["residency_status"],"rt_id": string,"unit_id": string,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "birth_date"?: string | null,"created_at"?: string,"estate_id": string,"full_name": string,"gender"?: Database["public"]['Enums']["gender"] | null,"household_id": string,"id"?: string,"is_active"?: boolean,"joined_at"?: string | null,"left_at"?: string | null,"nickname"?: string | null,"nik_masked"?: string | null,"occupation"?: string | null,"phone"?: string | null,"relationship": Database["public"]['Enums']["relationship"],"religion"?: string | null,"residency_status"?: Database["public"]['Enums']["residency_status"],"rt_id": string,"unit_id": string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "birth_date"?: string | null,"created_at"?: string,"estate_id"?: string,"full_name"?: string,"gender"?: Database["public"]['Enums']["gender"] | null,"household_id"?: string,"id"?: string,"is_active"?: boolean,"joined_at"?: string | null,"left_at"?: string | null,"nickname"?: string | null,"nik_masked"?: string | null,"occupation"?: string | null,"phone"?: string | null,"relationship"?: Database["public"]['Enums']["relationship"],"religion"?: string | null,"residency_status"?: Database["public"]['Enums']["residency_status"],"rt_id"?: string,"unit_id"?: string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "residents_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "residents_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "residents_rt_id_fkey"
      columns: ["rt_id"]
isOneToOne: false
      referencedRelation: "rts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "residents_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"rts": {
                  Row: {
                    "created_at": string,"deactivated_at": string | null,"estate_id": string,"id": string,"is_active": boolean,"name": string | null,"number": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deactivated_at"?: string | null,"estate_id": string,"id"?: string,"is_active"?: boolean,"name"?: string | null,"number": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"deactivated_at"?: string | null,"estate_id"?: string,"id"?: string,"is_active"?: boolean,"name"?: string | null,"number"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rts_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"security_posts": {
                  Row: {
                    "estate_id": string,"id": string,"is_active": boolean,"lat": number | null,"lng": number | null,"name": string,"phone": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "estate_id": string,"id"?: string,"is_active"?: boolean,"lat"?: number | null,"lng"?: number | null,"name": string,"phone"?: string | null
                  }
                  Update: {
                    "estate_id"?: string,"id"?: string,"is_active"?: boolean,"lat"?: number | null,"lng"?: number | null,"name"?: string,"phone"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "security_posts_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"security_shifts": {
                  Row: {
                    "check_in_at": string | null,"check_in_lat": number | null,"check_in_lng": number | null,"check_in_photo_path": string | null,"check_out_at": string | null,"check_out_photo_path": string | null,"created_at": string,"created_by": string | null,"end_at": string,"estate_id": string,"id": string,"is_late": boolean,"notes": string | null,"post_id": string | null,"shift_date": string,"start_at": string,"status": Database["public"]['Enums']["shift_status"],"template_id": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "check_in_at"?: string | null,"check_in_lat"?: number | null,"check_in_lng"?: number | null,"check_in_photo_path"?: string | null,"check_out_at"?: string | null,"check_out_photo_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"end_at": string,"estate_id": string,"id"?: string,"is_late"?: boolean,"notes"?: string | null,"post_id"?: string | null,"shift_date": string,"start_at": string,"status"?: Database["public"]['Enums']["shift_status"],"template_id"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "check_in_at"?: string | null,"check_in_lat"?: number | null,"check_in_lng"?: number | null,"check_in_photo_path"?: string | null,"check_out_at"?: string | null,"check_out_photo_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"end_at"?: string,"estate_id"?: string,"id"?: string,"is_late"?: boolean,"notes"?: string | null,"post_id"?: string | null,"shift_date"?: string,"start_at"?: string,"status"?: Database["public"]['Enums']["shift_status"],"template_id"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "security_shifts_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "security_shifts_estate_id_post_id_fkey"
      columns: ["estate_id","post_id"]
isOneToOne: false
      referencedRelation: "security_posts"
      referencedColumns: ["estate_id","id"]
    },{
      foreignKeyName: "security_shifts_estate_id_template_id_fkey"
      columns: ["estate_id","template_id"]
isOneToOne: false
      referencedRelation: "shift_templates"
      referencedColumns: ["estate_id","id"]
    }
                  ]
                },"sensitive_access_logs": {
                  Row: {
                    "actor_id": string,"created_at": string,"estate_id": string,"failure_reason": string | null,"field": string,"household_id": string | null,"id": number,"ip": unknown,"reason_code": string,"reason_text": string | null,"resident_id": string | null,"success": boolean,"user_agent": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"created_at"?: string,"estate_id": string,"failure_reason"?: string | null,"field": string,"household_id"?: string | null,"id"?: never,"ip"?: unknown,"reason_code": string,"reason_text"?: string | null,"resident_id"?: string | null,"success": boolean,"user_agent"?: string | null
                  }
                  Update: {
                    "actor_id"?: string,"created_at"?: string,"estate_id"?: string,"failure_reason"?: string | null,"field"?: string,"household_id"?: string | null,"id"?: never,"ip"?: unknown,"reason_code"?: string,"reason_text"?: string | null,"resident_id"?: string | null,"success"?: boolean,"user_agent"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"shift_swap_requests": {
                  Row: {
                    "coordinator_decided_at": string | null,"coordinator_id": string | null,"created_at": string,"estate_id": string,"id": string,"peer_decided_at": string | null,"reason": string | null,"requester_id": string,"shift_id": string,"status": Database["public"]['Enums']["swap_status"],"target_shift_id": string | null,"target_user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "coordinator_decided_at"?: string | null,"coordinator_id"?: string | null,"created_at"?: string,"estate_id": string,"id"?: string,"peer_decided_at"?: string | null,"reason"?: string | null,"requester_id": string,"shift_id": string,"status"?: Database["public"]['Enums']["swap_status"],"target_shift_id"?: string | null,"target_user_id": string
                  }
                  Update: {
                    "coordinator_decided_at"?: string | null,"coordinator_id"?: string | null,"created_at"?: string,"estate_id"?: string,"id"?: string,"peer_decided_at"?: string | null,"reason"?: string | null,"requester_id"?: string,"shift_id"?: string,"status"?: Database["public"]['Enums']["swap_status"],"target_shift_id"?: string | null,"target_user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shift_swap_requests_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shift_swap_requests_shift_id_fkey"
      columns: ["shift_id"]
isOneToOne: false
      referencedRelation: "security_shifts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shift_swap_requests_shift_id_fkey"
      columns: ["shift_id"]
isOneToOne: false
      referencedRelation: "v_security_on_duty"
      referencedColumns: ["shift_id"]
    },{
      foreignKeyName: "shift_swap_requests_target_shift_id_fkey"
      columns: ["target_shift_id"]
isOneToOne: false
      referencedRelation: "security_shifts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shift_swap_requests_target_shift_id_fkey"
      columns: ["target_shift_id"]
isOneToOne: false
      referencedRelation: "v_security_on_duty"
      referencedColumns: ["shift_id"]
    }
                  ]
                },"shift_templates": {
                  Row: {
                    "end_time": string,"estate_id": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"start_time": string
                  }
                  ComputedFields: never
                  Insert: {
                    "end_time": string,"estate_id": string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"start_time": string
                  }
                  Update: {
                    "end_time"?: string,"estate_id"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"start_time"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shift_templates_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"ticket_events": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"estate_id": string,"from_status": Database["public"]['Enums']["ticket_status"] | null,"id": string,"note": string | null,"ticket_id": string,"to_status": Database["public"]['Enums']["ticket_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"estate_id": string,"from_status"?: Database["public"]['Enums']["ticket_status"] | null,"id"?: string,"note"?: string | null,"ticket_id": string,"to_status": Database["public"]['Enums']["ticket_status"]
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"estate_id"?: string,"from_status"?: Database["public"]['Enums']["ticket_status"] | null,"id"?: string,"note"?: string | null,"ticket_id"?: string,"to_status"?: Database["public"]['Enums']["ticket_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_events_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_events_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "maintenance_tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"unit_component_exemptions": {
                  Row: {
                    "component_id": string,"created_at": string,"created_by": string | null,"estate_id": string,"id": string,"reason": string,"revoked_at": string | null,"revoked_by": string | null,"unit_id": string,"valid_from": string,"valid_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "component_id": string,"created_at"?: string,"created_by"?: string | null,"estate_id": string,"id"?: string,"reason": string,"revoked_at"?: string | null,"revoked_by"?: string | null,"unit_id": string,"valid_from": string,"valid_until"?: string | null
                  }
                  Update: {
                    "component_id"?: string,"created_at"?: string,"created_by"?: string | null,"estate_id"?: string,"id"?: string,"reason"?: string,"revoked_at"?: string | null,"revoked_by"?: string | null,"unit_id"?: string,"valid_from"?: string,"valid_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "unit_component_exemptions_component_id_fkey"
      columns: ["component_id"]
isOneToOne: false
      referencedRelation: "billing_components"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "unit_component_exemptions_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "unit_component_exemptions_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"unit_credits": {
                  Row: {
                    "amount": number,"applied_payment_id": string | null,"created_at": string,"created_by": string | null,"estate_id": string,"id": string,"note": string | null,"source_payment_id": string | null,"unit_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"applied_payment_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"estate_id": string,"id"?: string,"note"?: string | null,"source_payment_id"?: string | null,"unit_id": string
                  }
                  Update: {
                    "amount"?: number,"applied_payment_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"estate_id"?: string,"id"?: string,"note"?: string | null,"source_payment_id"?: string | null,"unit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "unit_credits_applied_payment_id_fkey"
      columns: ["applied_payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "unit_credits_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "unit_credits_source_payment_id_fkey"
      columns: ["source_payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "unit_credits_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"unit_owners": {
                  Row: {
                    "created_at": string,"email": string | null,"estate_id": string,"full_name": string,"id": string,"is_primary": boolean,"phone": string | null,"since": string | null,"unit_id": string,"until": string | null,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string | null,"estate_id": string,"full_name": string,"id"?: string,"is_primary"?: boolean,"phone"?: string | null,"since"?: string | null,"unit_id": string,"until"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"email"?: string | null,"estate_id"?: string,"full_name"?: string,"id"?: string,"is_primary"?: boolean,"phone"?: string | null,"since"?: string | null,"unit_id"?: string,"until"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "unit_owners_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "unit_owners_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"units": {
                  Row: {
                    "billing_party": Database["public"]['Enums']["billing_party"],"block_id": string,"created_at": string,"estate_id": string,"id": string,"invite_code_created_at": string | null,"invite_code_hash": string | null,"is_billable": boolean,"label": string,"map_x": number | null,"map_y": number | null,"notes": string | null,"number": string,"occupancy_status": Database["public"]['Enums']["occupancy_status"],"rt_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_party"?: Database["public"]['Enums']["billing_party"],"block_id": string,"created_at"?: string,"estate_id": string,"id"?: string,"invite_code_created_at"?: string | null,"invite_code_hash"?: string | null,"is_billable"?: boolean,"label": string,"map_x"?: number | null,"map_y"?: number | null,"notes"?: string | null,"number": string,"occupancy_status"?: Database["public"]['Enums']["occupancy_status"],"rt_id": string,"updated_at"?: string
                  }
                  Update: {
                    "billing_party"?: Database["public"]['Enums']["billing_party"],"block_id"?: string,"created_at"?: string,"estate_id"?: string,"id"?: string,"invite_code_created_at"?: string | null,"invite_code_hash"?: string | null,"is_billable"?: boolean,"label"?: string,"map_x"?: number | null,"map_y"?: number | null,"notes"?: string | null,"number"?: string,"occupancy_status"?: Database["public"]['Enums']["occupancy_status"],"rt_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "units_block_id_fkey"
      columns: ["block_id"]
isOneToOne: false
      referencedRelation: "blocks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "units_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "units_rt_id_fkey"
      columns: ["rt_id"]
isOneToOne: false
      referencedRelation: "rts"
      referencedColumns: ["id"]
    }
                  ]
                },"user_roles": {
                  Row: {
                    "estate_id": string,"granted_at": string,"granted_by": string | null,"id": string,"revoked_at": string | null,"revoked_by": string | null,"role": Database["public"]['Enums']["app_role"],"rt_id": string | null,"source_estate_role_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "estate_id": string,"granted_at"?: string,"granted_by"?: string | null,"id"?: string,"revoked_at"?: string | null,"revoked_by"?: string | null,"role": Database["public"]['Enums']["app_role"],"rt_id"?: string | null,"source_estate_role_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "estate_id"?: string,"granted_at"?: string,"granted_by"?: string | null,"id"?: string,"revoked_at"?: string | null,"revoked_by"?: string | null,"role"?: Database["public"]['Enums']["app_role"],"rt_id"?: string | null,"source_estate_role_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_roles_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_roles_rt_id_fkey"
      columns: ["rt_id"]
isOneToOne: false
      referencedRelation: "rts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_roles_source_estate_role_fk"
      columns: ["source_estate_role_id","estate_id"]
isOneToOne: false
      referencedRelation: "estate_roles"
      referencedColumns: ["id","estate_id"]
    }
                  ]
                },"vendor_bank_accounts": {
                  Row: {
                    "account_holder": string,"account_number": string,"bank_name": string,"estate_id": string,"updated_at": string,"vendor_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_holder": string,"account_number": string,"bank_name": string,"estate_id": string,"updated_at"?: string,"vendor_id": string
                  }
                  Update: {
                    "account_holder"?: string,"account_number"?: string,"bank_name"?: string,"estate_id"?: string,"updated_at"?: string,"vendor_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vendor_bank_accounts_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: true
      referencedRelation: "vendors"
      referencedColumns: ["id"]
    }
                  ]
                },"vendor_contracts": {
                  Row: {
                    "created_at": string,"document_id": string | null,"end_date": string | null,"estate_id": string,"id": string,"reminder_days": number,"reminder_sent_at": string | null,"start_date": string,"status": Database["public"]['Enums']["contract_status"],"title": string,"updated_at": string,"value": number | null,"vendor_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"document_id"?: string | null,"end_date"?: string | null,"estate_id": string,"id"?: string,"reminder_days"?: number,"reminder_sent_at"?: string | null,"start_date": string,"status"?: Database["public"]['Enums']["contract_status"],"title": string,"updated_at"?: string,"value"?: number | null,"vendor_id": string
                  }
                  Update: {
                    "created_at"?: string,"document_id"?: string | null,"end_date"?: string | null,"estate_id"?: string,"id"?: string,"reminder_days"?: number,"reminder_sent_at"?: string | null,"start_date"?: string,"status"?: Database["public"]['Enums']["contract_status"],"title"?: string,"updated_at"?: string,"value"?: number | null,"vendor_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vendor_contracts_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vendor_contracts_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vendor_contracts_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["id"]
    }
                  ]
                },"vendor_ratings": {
                  Row: {
                    "comment": string | null,"created_at": string,"estate_id": string,"id": string,"rated_by": string,"rating": number,"ticket_id": string | null,"vendor_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comment"?: string | null,"created_at"?: string,"estate_id": string,"id"?: string,"rated_by"?: string,"rating": number,"ticket_id"?: string | null,"vendor_id": string
                  }
                  Update: {
                    "comment"?: string | null,"created_at"?: string,"estate_id"?: string,"id"?: string,"rated_by"?: string,"rating"?: number,"ticket_id"?: string | null,"vendor_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vendor_ratings_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vendor_ratings_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "maintenance_tickets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vendor_ratings_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["id"]
    }
                  ]
                },"vendors": {
                  Row: {
                    "address": string | null,"bank_account_masked": string | null,"category": Database["public"]['Enums']["vendor_category"],"contact_name": string | null,"created_at": string,"email": string | null,"estate_id": string,"id": string,"name": string,"notes": string | null,"phone": string | null,"status": Database["public"]['Enums']["vendor_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"bank_account_masked"?: string | null,"category": Database["public"]['Enums']["vendor_category"],"contact_name"?: string | null,"created_at"?: string,"email"?: string | null,"estate_id": string,"id"?: string,"name": string,"notes"?: string | null,"phone"?: string | null,"status"?: Database["public"]['Enums']["vendor_status"],"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"bank_account_masked"?: string | null,"category"?: Database["public"]['Enums']["vendor_category"],"contact_name"?: string | null,"created_at"?: string,"email"?: string | null,"estate_id"?: string,"id"?: string,"name"?: string,"notes"?: string | null,"phone"?: string | null,"status"?: Database["public"]['Enums']["vendor_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vendors_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"visitor_logs": {
                  Row: {
                    "anonymized_at": string | null,"check_in_at": string | null,"check_in_by": string | null,"check_out_at": string | null,"check_out_by": string | null,"created_at": string,"decision_deadline_at": string | null,"estate_id": string,"host_decided_at": string | null,"host_decided_by": string | null,"host_decision": Database["public"]['Enums']["host_decision"] | null,"host_id": string | null,"id": string,"notes": string | null,"pass_id": string | null,"photo_path": string | null,"purpose": string | null,"rt_id": string,"status": Database["public"]['Enums']["visitor_log_status"],"unit_id": string,"vehicle_plate": string | null,"visitor_name": string | null,"visitor_phone": string | null,"visitor_type": Database["public"]['Enums']["visitor_type"],"watchlist_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "anonymized_at"?: string | null,"check_in_at"?: string | null,"check_in_by"?: string | null,"check_out_at"?: string | null,"check_out_by"?: string | null,"created_at"?: string,"decision_deadline_at"?: string | null,"estate_id": string,"host_decided_at"?: string | null,"host_decided_by"?: string | null,"host_decision"?: Database["public"]['Enums']["host_decision"] | null,"host_id"?: string | null,"id"?: string,"notes"?: string | null,"pass_id"?: string | null,"photo_path"?: string | null,"purpose"?: string | null,"rt_id": string,"status": Database["public"]['Enums']["visitor_log_status"],"unit_id": string,"vehicle_plate"?: string | null,"visitor_name"?: string | null,"visitor_phone"?: string | null,"visitor_type": Database["public"]['Enums']["visitor_type"],"watchlist_id"?: string | null
                  }
                  Update: {
                    "anonymized_at"?: string | null,"check_in_at"?: string | null,"check_in_by"?: string | null,"check_out_at"?: string | null,"check_out_by"?: string | null,"created_at"?: string,"decision_deadline_at"?: string | null,"estate_id"?: string,"host_decided_at"?: string | null,"host_decided_by"?: string | null,"host_decision"?: Database["public"]['Enums']["host_decision"] | null,"host_id"?: string | null,"id"?: string,"notes"?: string | null,"pass_id"?: string | null,"photo_path"?: string | null,"purpose"?: string | null,"rt_id"?: string,"status"?: Database["public"]['Enums']["visitor_log_status"],"unit_id"?: string,"vehicle_plate"?: string | null,"visitor_name"?: string | null,"visitor_phone"?: string | null,"visitor_type"?: Database["public"]['Enums']["visitor_type"],"watchlist_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "visitor_logs_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "visitor_logs_pass_id_fkey"
      columns: ["pass_id"]
isOneToOne: false
      referencedRelation: "visitor_passes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "visitor_logs_rt_id_fkey"
      columns: ["rt_id"]
isOneToOne: false
      referencedRelation: "rts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "visitor_logs_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "visitor_logs_watchlist_id_fkey"
      columns: ["watchlist_id"]
isOneToOne: false
      referencedRelation: "visitor_watchlist"
      referencedColumns: ["id"]
    }
                  ]
                },"visitor_passes": {
                  Row: {
                    "cancelled_at": string | null,"created_at": string,"estate_id": string,"host_id": string,"id": string,"is_multi_entry": boolean,"purpose": string | null,"status": Database["public"]['Enums']["visitor_pass_status"],"token_hash": string,"unit_id": string,"used_count": number,"valid_from": string,"valid_until": string,"vehicle_plate": string | null,"visitor_name": string,"visitor_phone": string | null,"visitor_type": Database["public"]['Enums']["visitor_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled_at"?: string | null,"created_at"?: string,"estate_id": string,"host_id": string,"id"?: string,"is_multi_entry"?: boolean,"purpose"?: string | null,"status"?: Database["public"]['Enums']["visitor_pass_status"],"token_hash": string,"unit_id": string,"used_count"?: number,"valid_from": string,"valid_until": string,"vehicle_plate"?: string | null,"visitor_name": string,"visitor_phone"?: string | null,"visitor_type"?: Database["public"]['Enums']["visitor_type"]
                  }
                  Update: {
                    "cancelled_at"?: string | null,"created_at"?: string,"estate_id"?: string,"host_id"?: string,"id"?: string,"is_multi_entry"?: boolean,"purpose"?: string | null,"status"?: Database["public"]['Enums']["visitor_pass_status"],"token_hash"?: string,"unit_id"?: string,"used_count"?: number,"valid_from"?: string,"valid_until"?: string,"vehicle_plate"?: string | null,"visitor_name"?: string,"visitor_phone"?: string | null,"visitor_type"?: Database["public"]['Enums']["visitor_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "visitor_passes_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "visitor_passes_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"visitor_watchlist": {
                  Row: {
                    "created_at": string,"created_by": string | null,"estate_id": string,"id": string,"is_active": boolean,"name": string | null,"reason": string,"vehicle_plate": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"estate_id": string,"id"?: string,"is_active"?: boolean,"name"?: string | null,"reason": string,"vehicle_plate"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"estate_id"?: string,"id"?: string,"is_active"?: boolean,"name"?: string | null,"reason"?: string,"vehicle_plate"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "visitor_watchlist_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "v_cash_balances": {
                  Row: {
                    "balance": number | null,"cash_account_id": string,"estate_id": string,"name": string,"type": Database["public"]['Enums']["cash_account_type"]
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "cash_accounts_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    }
                  ]
                },"v_security_on_duty": {
                  Row: {
                    "end_at": string,"estate_id": string,"full_name": string,"post_id": string | null,"post_name": string | null,"shift_id": string,"start_at": string,"status": Database["public"]['Enums']["shift_status"],"user_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "security_shifts_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "security_shifts_estate_id_post_id_fkey"
      columns: ["estate_id","post_id"]
isOneToOne: false
      referencedRelation: "security_posts"
      referencedColumns: ["estate_id","id"]
    }
                  ]
                },"v_unit_ipl_status": {
                  Row: {
                    "amount": number | null,"block_id": string,"collected_amount": number | null,"estate_id": string,"has_installment": boolean | null,"installment_paid_amount": number | null,"period": string | null,"rt_id": string,"status": string | null,"unit_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "bills_block_id_fkey"
      columns: ["block_id"]
isOneToOne: false
      referencedRelation: "blocks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bills_estate_id_fkey"
      columns: ["estate_id"]
isOneToOne: false
      referencedRelation: "estates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bills_rt_id_fkey"
      columns: ["rt_id"]
isOneToOne: false
      referencedRelation: "rts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bills_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "accept_household_invite":
{ Args: { "p_token": string }; Returns: undefined
                           },
"acknowledge_panic":
{ Args: { "p_id": string }; Returns: Json
                           },
"add_document_version":
{ Args: { "p_document_id": string,"p_file_name"?: string,"p_file_path": string,"p_mime": string,"p_note"?: string,"p_size": number }; Returns: number
                           },
"add_meeting_action_item":
{ Args: { "p_assignee": string,"p_due_date": string,"p_event_id": string,"p_title": string }; Returns: string
                           },
"add_poll_comment":
{ Args: { "p_body": string,"p_parent_id"?: string,"p_poll_id": string }; Returns: string
                           },
"add_report_comment":
{ Args: { "p_body": string,"p_internal"?: boolean,"p_report_id": string }; Returns: string
                           },
"add_unit_component_exemption":
{ Args: { "p_component_ids": (string)[],"p_reason": string,"p_unit_id": string,"p_valid_from": string,"p_valid_until": string }; Returns: (string)[]
                           },
"anonymize_user_account":
{ Args: { "p_user_id": string }; Returns: Json
                           },
"apply_unit_credits":
{ Args: { "p_unit_id"?: string }; Returns: number
                           },
"approve_cash_transaction":
{ Args: { "p_id": string,"p_note"?: string }; Returns: undefined
                           },
"approve_payment":
{ Args: { "p_allocations"?: Json,"p_payment_id": string }; Returns: {
              "estate_id": string,
"id": string,
"issued_at": string,
"issued_by": string | null,
"number": string,
"payment_id": string,
"public_code": string,
"snapshot": NonNullable<Json>,
"unit_id": string,
"void_reason": string | null,
"voided_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "receipts"
        isOneToOne: true
        isSetofReturn: false
      } },
"approve_waiver":
{ Args: { "p_bill_id": string,"p_note"?: string }; Returns: undefined
                           },
"archive_document":
{ Args: { "p_document_id": string }; Returns: undefined
                           },
"archive_levy":
{ Args: { "p_levy_id": string }; Returns: undefined
                           },
"assign_estate_role":
{ Args: { "p_estate_role_id": string,"p_rt_id"?: string,"p_user_id": string }; Returns: undefined
                           },
"assign_report":
{ Args: { "p_report_id": string,"p_user_id"?: string }; Returns: undefined
                           },
"bulk_import_units":
{ Args: { "p_rows": Json }; Returns: Json
                           },
"cancel_advance_bill":
{ Args: { "p_bill_id": string }; Returns: undefined
                           },
"cancel_approval_request":
{ Args: { "p_request_id": string }; Returns: undefined
                           },
"cancel_asset_loan":
{ Args: { "p_loan_id": string }; Returns: undefined
                           },
"cancel_bill":
{ Args: { "p_bill_id": string,"p_reason": string }; Returns: undefined
                           },
"cancel_business_ad":
{ Args: { "p_ad_id": string }; Returns: undefined
                           },
"cancel_installment_plan":
{ Args: { "p_bill_id": string,"p_reason"?: string }; Returns: undefined
                           },
"cancel_panic":
{ Args: { "p_id": string,"p_reason"?: string }; Returns: undefined
                           },
"cancel_payment":
{ Args: { "p_payment_id": string }; Returns: undefined
                           },
"cancel_poll":
{ Args: { "p_poll_id": string,"p_reason": string }; Returns: undefined
                           },
"cancel_security_shift":
{ Args: { "p_shift_id": string }; Returns: undefined
                           },
"cancel_visitor_pass":
{ Args: { "p_pass_id": string }; Returns: undefined
                           },
"cast_vote":
{ Args: { "p_client_request_id"?: string,"p_option_ids": (string)[],"p_poll_id": string }; Returns: boolean
                           },
"claim_proof_checks":
{ Args: { "p_limit"?: number }; Returns: {
              "amount": number,"api_key": string,"attempts": number,"check_id": string,"dest_account_holder": string,"dest_account_number": string,"dest_bank": string,"dest_name": string,"estate_id": string,"model": string,"payment_id": string,"proof_path": string
            }[]
                           },
"close_finance_period":
{ Args: { "p_document_id"?: string,"p_period": string }; Returns: string
                           },
"close_poll_early":
{ Args: { "p_poll_id": string,"p_reason": string }; Returns: undefined
                           },
"complete_action_item":
{ Args: { "p_id": string }; Returns: undefined
                           },
"complete_proof_check":
{ Args: { "p_id": string,"p_reason": string,"p_result": Json,"p_retry_in_minutes"?: number,"p_status": string,"p_usage": Json }; Returns: undefined
                           },
"consume_resident_activation":
{ Args: { "p_consent_version": string,"p_ip"?: string,"p_token_hash": string }; Returns: Json
                           },
"convert_report_to_ticket":
{ Args: { "p_facility_id"?: string,"p_priority"?: Database["public"]['Enums']["ticket_priority"],"p_report_id": string }; Returns: string
                           },
"copy_security_schedule":
{ Args: { "p_from_end": string,"p_from_start": string,"p_to_start": string }; Returns: {
              "conflict_count": number,"copied_count": number,"skipped_count": number
            }[]
                           },
"create_advance_bills":
{ Args: { "p_months": number,"p_unit_id": string }; Returns: {
              "ad_id": string | null,
"amount": number,
"asset_loan_id": string | null,
"bill_type": Database["public"]['Enums']["bill_type"],
"block_id": string,
"cancelled_reason": string | null,
"created_at": string,
"description": string | null,
"due_date": string,
"estate_id": string,
"id": string,
"is_advance": boolean,
"levy_id": string | null,
"paid_amount": number,
"paid_at": string | null,
"period": string | null,
"rt_id": string,
"status": Database["public"]['Enums']["bill_status"],
"unit_id": string,
"updated_at": string,
"waive_approved_by": string | null,
"waived_by": string | null,
"waived_reason": string | null,
"waiver_level": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "bills"
        isOneToOne: false
        isSetofReturn: true
      } },
"create_document":
{ Args: { "p_access_level": Database["public"]['Enums']["doc_access_level"],"p_access_roles": (Database["public"]['Enums']["app_role"])[],"p_description": string,"p_doc_date": string,"p_document_id": string,"p_file_name": string,"p_file_path": string,"p_folder_id": string,"p_mime": string,"p_size": number,"p_tags": (string)[],"p_title": string }; Returns: string
                           },
"create_estate_role":
{ Args: { "p_base_roles": (Database["public"]['Enums']["app_role"])[],"p_description": string,"p_name": string }; Returns: string
                           },
"create_household_invite":
{ Args: { "p_resident_id": string }; Returns: string
                           },
"create_levy":
{ Args: { "p_amount": number,"p_audience_rt_ids"?: (string)[],"p_cash_account_id"?: string,"p_description": string,"p_due_date": string,"p_name": string }; Returns: string
                           },
"create_maintenance_ticket":
{ Args: { "p_assignee_id"?: string,"p_before_photo_paths"?: (string)[],"p_cost_estimate"?: number,"p_description": string,"p_facility_id": string,"p_id": string,"p_priority": Database["public"]['Enums']["ticket_priority"],"p_title": string,"p_vendor_id"?: string }; Returns: string
                           },
"create_report":
{ Args: { "p_category": Database["public"]['Enums']["report_category"],"p_description": string,"p_id": string,"p_location": string,"p_photo_paths": (string)[],"p_title": string,"p_unit_id": string,"p_visibility": Database["public"]['Enums']["content_visibility"] }; Returns: string
                           },
"create_visitor_pass":
{ Args: { "p_client_request_id"?: string,"p_multi_entry"?: boolean,"p_phone"?: string,"p_plate"?: string,"p_purpose"?: string,"p_type": Database["public"]['Enums']["visitor_type"],"p_unit_id": string,"p_valid_from": string,"p_valid_until": string,"p_visitor_name": string }; Returns: Json
                           },
"deactivate_resident":
{ Args: { "p_left_at"?: string,"p_reason"?: string,"p_resident_id": string }; Returns: undefined
                           },
"decide_approval_request":
{ Args: { "p_decision": string,"p_reason"?: string,"p_request_id": string }; Returns: undefined
                           },
"decide_asset_loan":
{ Args: { "p_decision": string,"p_loan_id": string,"p_reason"?: string }; Returns: undefined
                           },
"decide_shift_swap":
{ Args: { "p_approve": boolean,"p_request_id": string }; Returns: undefined
                           },
"delete_cash_account":
{ Args: { "p_account_id": string }; Returns: undefined
                           },
"delete_estate_role":
{ Args: { "p_id": string }; Returns: undefined
                           },
"edit_poll_comment":
{ Args: { "p_body": string,"p_comment_id": string }; Returns: undefined
                           },
"export_my_data":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"extend_poll":
{ Args: { "p_closes_at": string,"p_poll_id": string }; Returns: undefined
                           },
"finish_resident_registration":
{ Args: { "p_nonce": string,"p_user_id": string }; Returns: Json
                           },
"finish_retired_attendance_photos":
{ Args: { "p_paths": (string)[] }; Returns: undefined
                           },
"finish_retired_visitor_photos":
{ Args: { "p_paths": (string)[] }; Returns: undefined
                           },
"flag_poll_comment":
{ Args: { "p_comment_id": string }; Returns: undefined
                           },
"generate_monthly_bills":
{ Args: { "p_estate_id": string,"p_period": string }; Returns: number
                           },
"generate_series_events":
{ Args: { "p_series_id"?: string }; Returns: number
                           },
"generate_unit_invite_code":
{ Args: { "p_unit_id": string }; Returns: string
                           },
"get_ad_availability":
{ Args: { "p_days": number,"p_start": string }; Returns: Json
                           },
"get_ad_quote":
{ Args: { "p_days": number,"p_with_push": boolean }; Returns: Json
                           },
"get_admin_dashboard_summary":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_ai_check_settings":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_announcement_read_stats":
{ Args: { "p_id": string }; Returns: Json
                           },
"get_approval_matrix":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_arrears":
{ Args: { "p_block_id"?: string,"p_cursor"?: string,"p_limit"?: number,"p_min_months"?: number,"p_period"?: string,"p_rt_id"?: string,"p_status"?: Database["public"]['Enums']["bill_status"] }; Returns: Json
                           },
"get_asset_availability":
{ Args: { "p_asset_id": string,"p_from": string,"p_to": string }; Returns: {
              "end_at": string,"quantity_used": number,"start_at": string
            }[]
                           },
"get_asset_loan_approvals":
{ Args: { "p_loan_ids": (string)[] }; Returns: Json
                           },
"get_audit_filter_options":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_bill_destinations":
{ Args: { "p_unit_id": string }; Returns: {
              "bill_id": string,"cash_account_id": string
            }[]
                           },
"get_bill_summary":
{ Args: { "p_period"?: string,"p_status"?: string }; Returns: Json
                           },
"get_cash_summary":
{ Args: { "p_cash_account_id"?: string,"p_from": string,"p_to": string }; Returns: Json
                           },
"get_cash_tx_summary":
{ Args: { "p_account"?: string,"p_status"?: string }; Returns: Json
                           },
"get_compliance_dashboard":
{ Args: { "p_block_id"?: string,"p_period": string,"p_rt_id"?: string }; Returns: Json
                           },
"get_component_report":
{ Args: { "p_from": string,"p_to": string }; Returns: Json
                           },
"get_display_names":
{ Args: { "p_user_ids": (string)[] }; Returns: {
              "avatar_path": string,"full_name": string,"user_id": string
            }[]
                           },
"get_estate_plan":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_estate_public":
{ Args: { "p_slug": string }; Returns: Json
                           },
"get_event_rsvp_count":
{ Args: { "p_event_id": string }; Returns: number
                           },
"get_finance_report_data":
{ Args: { "p_from"?: string,"p_period": string,"p_to"?: string }; Returns: Json
                           },
"get_my_estate_slug":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"get_my_visitor_code":
{ Args: { "p_pass_id": string,"p_replace_legacy"?: boolean }; Returns: string
                           },
"get_my_visitor_manual_code":
{ Args: { "p_pass_id": string }; Returns: string
                           },
"get_on_duty_security":
{ Args: Record<PropertyKey, never>; Returns: {
              "end_at": string,"full_name": string,"post_name": string,"start_at": string
            }[]
                           },
"get_page_access_overrides":
{ Args: Record<PropertyKey, never>; Returns: {
              "path": string,"role": Database["public"]['Enums']["app_role"]
            }[]
                           },
"get_panic_event":
{ Args: { "p_id": string }; Returns: {
              "acknowledged_at": string,"acknowledged_by_name": string,"block_code": string,"can_acknowledge": boolean,"can_cancel": boolean,"can_help": boolean,"can_resolve": boolean,"can_set_type": boolean,"cancel_reason": string,"cancel_window_ends_at": string,"cancelled_at": string,"escalated_at": string,"id": string,"lat": number,"lng": number,"map_image_path": string,"map_x": number,"map_y": number,"neighbors_notified_at": string,"reporter_name": string,"reporter_phone": string,"resolution_note": string,"resolved_at": string,"rt_number": number,"security_phone": string,"status": Database["public"]['Enums']["panic_status"],"triggered_at": string,"type": Database["public"]['Enums']["panic_type"],"unit_label": string
            }[]
                           },
"get_poll_results":
{ Args: { "p_poll_id": string }; Returns: Json
                           },
"get_population_stats":
{ Args: { "p_block_id"?: string,"p_rt_id"?: string }; Returns: Json
                           },
"get_report_ticket":
{ Args: { "p_report_id": string }; Returns: {
              "status": Database["public"]['Enums']["ticket_status"],"ticket_id": string,"title": string
            }[]
                           },
"get_resident_directory_summary":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_role_labels":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_security_attendance_summary":
{ Args: { "p_month": string }; Returns: {
              "absent_count": number,"completed_count": number,"full_name": string,"late_count": number,"shift_count": number,"user_id": string
            }[]
                           },
"get_security_roster":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "end_at": string,"full_name": string,"post_id": string,"post_name": string,"shift_date": string,"shift_id": string,"start_at": string,"status": Database["public"]['Enums']["shift_status"],"template_id": string,"template_name": string,"user_id": string
            }[]
                           },
"get_security_staff":
{ Args: Record<PropertyKey, never>; Returns: {
              "full_name": string,"user_id": string
            }[]
                           },
"get_ticket_report":
{ Args: { "p_ticket_id": string }; Returns: {
              "report_id": string,"status": Database["public"]['Enums']["report_status"],"title": string
            }[]
                           },
"get_unit_balance":
{ Args: { "p_unit_id": string }; Returns: Json
                           },
"get_vendor_overview":
{ Args: { "p_vendor_id": string }; Returns: {
              "done_count": number,"pending_amount": number,"rating_average": number,"rating_count": number,"ticket_count": number,"total_paid": number
            }[]
                           },
"get_visitor_pass_public":
{ Args: { "p_ip"?: unknown,"p_token": string }; Returns: Json
                           },
"grant_role":
{ Args: { "p_role": Database["public"]['Enums']["app_role"],"p_rt_id"?: string,"p_user_id": string }; Returns: undefined
                           },
"handover_asset":
{ Args: { "p_condition": Database["public"]['Enums']["asset_condition"],"p_loan_id": string,"p_note"?: string,"p_photo_paths": (string)[] }; Returns: undefined
                           },
"hide_poll_comment":
{ Args: { "p_comment_id": string,"p_reason": string }; Returns: undefined
                           },
"invite_to_meeting":
{ Args: { "p_event_id": string,"p_user_ids": (string)[] }; Returns: number
                           },
"is_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"join_club":
{ Args: { "p_club_id": string }; Returns: undefined
                           },
"join_panic_response":
{ Args: { "p_id": string }; Returns: undefined
                           },
"leave_club":
{ Args: { "p_club_id": string }; Returns: undefined
                           },
"list_active_ads":
{ Args: Record<PropertyKey, never>; Returns: {
              "ad_id": string,"body": string,"business_id": string,"business_name": string,"ends_on": string,"image_path": string,"title": string
            }[]
                           },
"list_admin_levies":
{ Args: Record<PropertyKey, never>; Returns: {
              "amount": number,"approval_level": number,"approvers": (string)[],"audience_rt_ids": (string)[],"cash_account_id": string,"description": string,"due_date": string,"id": string,"name": string,"status": Database["public"]['Enums']["publish_status"]
            }[]
                           },
"list_archived_documents":
{ Args: { "p_folder_id"?: string,"p_limit"?: number }; Returns: {
              "access_level": Database["public"]['Enums']["doc_access_level"],"access_roles": (Database["public"]['Enums']["app_role"])[],"archived_at": string,"created_at": string,"current_version": number,"description": string,"doc_date": string,"file_name": string,"file_path": string,"folder_id": string,"id": string,"mime_type": string,"size_bytes": number,"tags": (string)[],"title": string,"updated_at": string,"uploaded_by": string
            }[]
                           },
"list_assigned_asset_loans":
{ Args: Record<PropertyKey, never>; Returns: {
              "approval_level": number,
"asset_id": string,
"borrower_id": string,
"created_at": string,
"decided_at": string | null,
"decided_by": string | null,
"end_at": string,
"estate_id": string,
"event_id": string | null,
"handover_at": string | null,
"handover_by": string | null,
"handover_condition": Database["public"]['Enums']["asset_condition"] | null,
"handover_photo_paths": (string)[],
"id": string,
"notes": string | null,
"purpose": string,
"quantity": number,
"received_by": string | null,
"rejection_reason": string | null,
"return_condition": Database["public"]['Enums']["asset_condition"] | null,
"return_photo_paths": (string)[],
"returned_at": string | null,
"start_at": string,
"status": Database["public"]['Enums']["loan_status"],
"unit_id": string,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "asset_loans"
        isOneToOne: false
        isSetofReturn: true
      } },
"list_audit_logs":
{ Args: { "p_action"?: string,"p_actor_id"?: string,"p_before_created_at"?: string,"p_before_id"?: number,"p_from"?: string,"p_limit"?: number,"p_table"?: string,"p_to"?: string }; Returns: {
              "action": string,"actor_id": string,"actor_name": string,"changed_fields": (string)[],"created_at": string,"id": number,"record_id": string,"table_name": string
            }[]
                           },
"list_cameras":
{ Args: Record<PropertyKey, never>; Returns: {
              "app_link": string,"block_code": string,"channel_no": number,"id": string,"location_text": string,"name": string,"stream_gateway": string,"stream_host": string,"stream_mode": string,"stream_name": string,"stream_path": string,"stream_port": number,"visibility": Database["public"]['Enums']["camera_visibility"],"web_link": string
            }[]
                           },
"list_cameras_for_admin":
{ Args: Record<PropertyKey, never>; Returns: {
              "app_link": string,"block_id": string,"channel_no": number,"device_serial": string,"id": string,"is_active": boolean,"location_text": string,"name": string,"sort_order": number,"stream_gateway": string,"stream_host": string,"stream_mode": string,"stream_name": string,"stream_path": string,"stream_port": number,"visibility": Database["public"]['Enums']["camera_visibility"],"web_link": string
            }[]
                           },
"list_club_members":
{ Args: { "p_club_id": string }; Returns: {
              "full_name": string,"joined_at": string,"user_id": string
            }[]
                           },
"list_clubs":
{ Args: Record<PropertyKey, never>; Returns: {
              "description": string,"id": string,"is_active": boolean,"is_member": boolean,"member_count": number,"name": string,"next_event_at": string,"sport": string
            }[]
                           },
"list_document_years":
{ Args: Record<PropertyKey, never>; Returns: (number)[]
                           },
"list_estate_roles":
{ Args: Record<PropertyKey, never>; Returns: {
              "base_roles": (Database["public"]['Enums']["app_role"])[],"created_at": string,"description": string,"holder_count": number,"holders": Json,"id": string,"name": string,"updated_at": string
            }[]
                           },
"list_inside_visitors":
{ Args: Record<PropertyKey, never>; Returns: {
              "check_in_at": string,"id": string,"overdue": boolean,"unit_label": string,"visitor_name": string
            }[]
                           },
"list_installment_overview":
{ Args: { "p_cursor"?: string,"p_limit"?: number,"p_period"?: string,"p_rt_id"?: string }; Returns: Json
                           },
"list_maintenance_assignees":
{ Args: Record<PropertyKey, never>; Returns: {
              "full_name": string,"user_id": string
            }[]
                           },
"list_meeting_attendees":
{ Args: { "p_event_id": string }; Returns: {
              "attended": boolean,"full_name": string,"rsvp": Database["public"]['Enums']["rsvp_status"],"user_id": string
            }[]
                           },
"list_meeting_invitees":
{ Args: Record<PropertyKey, never>; Returns: {
              "full_name": string,"roles": (Database["public"]['Enums']["app_role"])[],"user_id": string
            }[]
                           },
"list_my_meeting_actions":
{ Args: Record<PropertyKey, never>; Returns: {
              "due_date": string,"event_id": string,"id": string,"title": string
            }[]
                           },
"list_my_unit_claims":
{ Args: Record<PropertyKey, never>; Returns: {
              "rt_number": number,"unit_id": string,"unit_label": string
            }[]
                           },
"list_panic_events":
{ Args: { "p_before"?: string,"p_before_id"?: string,"p_limit"?: number,"p_open_only"?: boolean }; Returns: {
              "acknowledged_by_name": string,"block_code": string,"id": string,"rt_number": number,"status": Database["public"]['Enums']["panic_status"],"triggered_at": string,"type": Database["public"]['Enums']["panic_type"],"unit_label": string
            }[]
                           },
"list_pending_approvals":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"list_pending_resident_activations":
{ Args: Record<PropertyKey, never>; Returns: {
              "expired": boolean,"expires_at": string,"full_name": string,"phone": string,"unit_label": string,"user_id": string
            }[]
                           },
"list_poll_comments":
{ Args: { "p_after"?: string,"p_after_id"?: string,"p_poll_id": string }; Returns: {
              "author_name": string,"block_code": string,"body": string,"can_edit": boolean,"can_flag": boolean,"can_moderate": boolean,"created_at": string,"flagged": boolean,"hidden": boolean,"id": string,"parent_id": string
            }[]
                           },
"list_report_assignees":
{ Args: { "p_report_id": string }; Returns: {
              "full_name": string,"user_id": string
            }[]
                           },
"list_reports":
{ Args: { "p_before"?: string,"p_before_id"?: string,"p_category"?: Database["public"]['Enums']["report_category"],"p_id"?: string,"p_limit"?: number,"p_rt_id"?: string,"p_scope": string,"p_status"?: Database["public"]['Enums']["report_status"] }; Returns: {
              "assigned_name": string,"assigned_to": string,"can_manage": boolean,"category": Database["public"]['Enums']["report_category"],"created_at": string,"description": string,"id": string,"is_mine": boolean,"location_text": string,"photo_paths": (string)[],"rating": number,"rating_comment": string,"rejection_reason": string,"reporter_name": string,"resolution_note": string,"rt_id": string,"rt_name": string,"status": Database["public"]['Enums']["report_status"],"title": string,"unit_label": string,"visibility": Database["public"]['Enums']["content_visibility"]
            }[]
                           },
"list_resident_directory":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_rt_id"?: string,"p_search"?: string,"p_status"?: string }; Returns: {
              "full_name": string,"gender": string,"household_id": string,"household_status": string,"occupancy": string,"occupation": string,"phone": string,"relationship": string,"residency_status": string,"resident_id": string,"rt_id": string,"rt_number": number,"total_count": number,"unit_label": string
            }[]
                           },
"list_retired_attendance_photos":
{ Args: Record<PropertyKey, never>; Returns: {
              "object_path": string
            }[]
                           },
"list_retired_visitor_photos":
{ Args: Record<PropertyKey, never>; Returns: {
              "object_path": string
            }[]
                           },
"list_security_alerts":
{ Args: { "p_days"?: number }; Returns: {
              "actor_id": string,"actor_name": string,"alert_date": string,"alert_key": string,"event_count": number,"first_at": string,"kind": string,"last_at": string,"severity": string
            }[]
                           },
"list_shift_swap_requests":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,"reason": string,"requester_id": string,"requester_name": string,"shift_start_at": string,"status": Database["public"]['Enums']["swap_status"],"target_name": string,"target_shift_start_at": string,"target_user_id": string
            }[]
                           },
"log_data_export":
{ Args: { "p_kind": string,"p_row_count": number }; Returns: undefined
                           },
"mark_all_notifications_read":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"mark_announcement_read":
{ Args: { "p_id": string }; Returns: undefined
                           },
"mark_household_moved_out":
{ Args: { "p_household_id": string,"p_move_out_date"?: string }; Returns: undefined
                           },
"mark_notification_read":
{ Args: { "p_id": string }; Returns: undefined
                           },
"mark_panic_seen":
{ Args: { "p_id": string }; Returns: undefined
                           },
"moderate_business":
{ Args: { "p_business_id": string,"p_decision": Database["public"]['Enums']["business_status"],"p_reason"?: string }; Returns: undefined
                           },
"moderate_business_ad":
{ Args: { "p_ad_id": string,"p_approve": boolean,"p_reason"?: string }; Returns: undefined
                           },
"move_block_to_rt":
{ Args: { "p_block_id": string,"p_rt_id": string }; Returns: number
                           },
"my_vote_status":
{ Args: { "p_poll_id": string }; Returns: {
              "can_vote": boolean,"eligible": boolean,"has_voted": boolean,"unit_label": string,"voted_on": string
            }[]
                           },
"open_poll":
{ Args: { "p_poll_id": string }; Returns: undefined
                           },
"peek_resident_activation":
{ Args: { "p_ip"?: string,"p_token_hash": string }; Returns: Json
                           },
"platform_create_estate":
{ Args: { "p_city"?: string,"p_name": string,"p_slug": string,"p_timezone"?: string }; Returns: Json
                           },
"platform_find_user_by_email":
{ Args: { "p_email": string }; Returns: string
                           },
"platform_grant_first_admin":
{ Args: { "p_estate_id": string,"p_user_id": string }; Returns: Json
                           },
"platform_list_estates":
{ Args: Record<PropertyKey, never>; Returns: {
              "active_households_count": number,"city": string,"created_at": string,"id": string,"is_active": boolean,"max_homes": number,"name": string,"slug": string,"timezone": string,"units_count": number
            }[]
                           },
"platform_set_estate_active":
{ Args: { "p_active": boolean,"p_estate_id": string }; Returns: Json
                           },
"platform_set_estate_plan":
{ Args: { "p_estate_id": string,"p_max_homes": number }; Returns: Json
                           },
"prepare_resident_registration":
{ Args: { "p_email": string,"p_full_name": string,"p_occupancy": Database["public"]['Enums']["household_occupancy"],"p_phone": string,"p_unit_id": string }; Returns: string
                           },
"prepare_staff_invite":
{ Args: { "p_email": string,"p_full_name": string,"p_phone": string,"p_roles": Json }; Returns: string
                           },
"preview_finance_period":
{ Args: { "p_period": string }; Returns: Json
                           },
"preview_visitor_entry":
{ Args: { "p_token": string }; Returns: Json
                           },
"publish_announcement":
{ Args: { "p_id": string,"p_publish_at"?: string }; Returns: undefined
                           },
"publish_levy":
{ Args: { "p_levy_id": string }; Returns: number
                           },
"publish_minutes":
{ Args: { "p_document_id": string,"p_event_id": string,"p_event_updated_at": string,"p_minutes_updated_at": string }; Returns: undefined
                           },
"rate_report":
{ Args: { "p_comment"?: string,"p_rating": number,"p_report_id": string }; Returns: undefined
                           },
"rate_vendor":
{ Args: { "p_comment"?: string,"p_rating": number,"p_ticket_id": string,"p_vendor_id": string }; Returns: undefined
                           },
"record_cash_payment":
{ Args: { "p_allocations"?: Json,"p_amount": number,"p_bill_ids": (string)[],"p_cash_account_id": string,"p_note"?: string,"p_unit_id": string }; Returns: {
              "estate_id": string,
"id": string,
"issued_at": string,
"issued_by": string | null,
"number": string,
"payment_id": string,
"public_code": string,
"snapshot": NonNullable<Json>,
"unit_id": string,
"void_reason": string | null,
"voided_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "receipts"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_cash_transaction":
{ Args: { "p_amount": number,"p_attachment_paths"?: (string)[],"p_cash_account_id": string,"p_category_id": string,"p_description": string,"p_direction": Database["public"]['Enums']["cash_direction"],"p_ticket_id"?: string,"p_trx_date": string,"p_vendor_id"?: string }; Returns: string
                           },
"record_ticket_expense":
{ Args: { "p_cash_account_id": string,"p_category_id": string,"p_ticket_id": string }; Returns: string
                           },
"redeem_unit_invite_code":
{ Args: { "p_code": string,"p_ip"?: unknown }; Returns: Json
                           },
"register_device_token":
{ Args: { "p_app_version"?: string,"p_platform": Database["public"]['Enums']["device_platform"],"p_token": string }; Returns: string
                           },
"reissue_resident_activation":
{ Args: { "p_user_id": string }; Returns: Json
                           },
"reject_cash_transaction":
{ Args: { "p_id": string,"p_note": string }; Returns: undefined
                           },
"reject_payment":
{ Args: { "p_payment_id": string,"p_reason_code": string,"p_reason_text"?: string }; Returns: undefined
                           },
"reject_waiver":
{ Args: { "p_bill_id": string,"p_note"?: string }; Returns: undefined
                           },
"release_resident_activation":
{ Args: { "p_token_hash": string }; Returns: undefined
                           },
"remove_club_member":
{ Args: { "p_club_id": string,"p_user_id": string }; Returns: undefined
                           },
"request_asset_loan":
{ Args: { "p_asset_id": string,"p_end_at": string,"p_event_id"?: string,"p_purpose": string,"p_quantity": number,"p_start_at": string }; Returns: string
                           },
"request_proof_recheck":
{ Args: { "p_payment_id": string }; Returns: undefined
                           },
"request_shift_swap":
{ Args: { "p_reason"?: string,"p_shift_id": string,"p_target_shift_id"?: string,"p_target_user_id": string }; Returns: string
                           },
"reset_approval_rules":
{ Args: { "p_subject": string }; Returns: undefined
                           },
"reset_page_access":
{ Args: { "p_role"?: Database["public"]['Enums']["app_role"] }; Returns: number
                           },
"resolve_panic":
{ Args: { "p_id": string,"p_note": string,"p_outcome": Database["public"]['Enums']["panic_status"] }; Returns: undefined
                           },
"respond_shift_swap":
{ Args: { "p_approve": boolean,"p_request_id": string }; Returns: undefined
                           },
"restore_document":
{ Args: { "p_document_id": string }; Returns: undefined
                           },
"resubmit_household":
{ Args: { "p_household_id": string,"p_kk_number"?: string,"p_members": Json,"p_move_in_date": string,"p_occupancy": Database["public"]['Enums']["household_occupancy"] }; Returns: undefined
                           },
"return_asset":
{ Args: { "p_condition": Database["public"]['Enums']["asset_condition"],"p_loan_id": string,"p_note"?: string,"p_photo_paths": (string)[] }; Returns: undefined
                           },
"reveal_household_kk_number":
{ Args: { "p_household_id": string,"p_reason_code": string,"p_reason_text"?: string }; Returns: Json
                           },
"reveal_resident_identity":
{ Args: { "p_reason_code": string,"p_reason_text"?: string,"p_resident_id": string }; Returns: Json
                           },
"revoke_estate_role":
{ Args: { "p_estate_role_id": string,"p_user_id": string }; Returns: undefined
                           },
"revoke_role":
{ Args: { "p_role": Database["public"]['Enums']["app_role"],"p_rt_id"?: string,"p_user_id": string }; Returns: undefined
                           },
"revoke_unit_component_exemption":
{ Args: { "p_id": string }; Returns: undefined
                           },
"rsvp_event":
{ Args: { "p_event_id": string,"p_status": Database["public"]['Enums']["rsvp_status"] }; Returns: undefined
                           },
"save_business_ad":
{ Args: { "p_body": string,"p_business_id": string,"p_days": number,"p_id": string,"p_image_path": string,"p_start": string,"p_title": string,"p_with_push": boolean }; Returns: string
                           },
"save_meeting_minutes":
{ Args: { "p_decisions": Json,"p_event_id": string,"p_present_user_ids": (string)[],"p_summary": string }; Returns: undefined
                           },
"save_poll":
{ Args: { "p_audience_rt_ids"?: (string)[],"p_auto_open"?: boolean,"p_closes_at": string,"p_description"?: string,"p_event_id"?: string,"p_id": string,"p_max_choices"?: number,"p_opens_at": string,"p_options": (string)[],"p_quorum_percent"?: number,"p_results_visibility"?: Database["public"]['Enums']["results_visibility"],"p_title": string,"p_type": Database["public"]['Enums']["poll_type"] }; Returns: string
                           },
"save_security_shift":
{ Args: { "p_post_id": string,"p_shift_date": string,"p_shift_id"?: string,"p_template_id": string,"p_user_id": string }; Returns: string
                           },
"search_documents":
{ Args: { "p_folder_id"?: string,"p_limit"?: number,"p_query"?: string,"p_year"?: number }; Returns: {
              "access_level": Database["public"]['Enums']["doc_access_level"],"access_roles": (Database["public"]['Enums']["app_role"])[],"created_at": string,"current_version": number,"description": string,"doc_date": string,"file_name": string,"file_path": string,"folder_id": string,"id": string,"mime_type": string,"size_bytes": number,"tags": (string)[],"title": string,"updated_at": string,"uploaded_by": string
            }[]
                           },
"search_units":
{ Args: { "p_limit"?: number,"p_query"?: string }; Returns: {
              "head_name": string,"label": string,"occupancy_status": Database["public"]['Enums']["occupancy_status"],"rt_number": number,"unit_id": string
            }[]
                           },
"security_check_in":
{ Args: { "p_lat": number,"p_lng": number,"p_photo_path": string,"p_shift_id": string }; Returns: undefined
                           },
"security_check_out":
{ Args: { "p_lat": number,"p_lng": number,"p_photo_path": string,"p_shift_id": string }; Returns: undefined
                           },
"send_payment_reminders":
{ Args: { "p_unit_ids": (string)[] }; Returns: number
                           },
"set_ai_check_settings":
{ Args: { "p_api_key"?: string,"p_enabled": boolean,"p_model": string }; Returns: undefined
                           },
"set_approval_rules":
{ Args: { "p_rows": Json,"p_subject": string }; Returns: undefined
                           },
"set_billing_rates":
{ Args: { "p_effective_from": string,"p_items": Json,"p_note"?: string }; Returns: number
                           },
"set_business_owner_status":
{ Args: { "p_business_id": string,"p_status": Database["public"]['Enums']["business_status"] }; Returns: undefined
                           },
"set_household_kk_number":
{ Args: { "p_household_id": string,"p_kk": string }; Returns: string
                           },
"set_page_access":
{ Args: { "p_allowed": boolean,"p_path": string,"p_role": Database["public"]['Enums']["app_role"] }; Returns: undefined
                           },
"set_panic_type":
{ Args: { "p_id": string,"p_type": Database["public"]['Enums']["panic_type"] }; Returns: undefined
                           },
"set_resident_identity":
{ Args: { "p_nik": string,"p_resident_id": string }; Returns: string
                           },
"set_role_labels":
{ Args: { "p_labels": Json }; Returns: undefined
                           },
"set_rt_active":
{ Args: { "p_active": boolean,"p_rt_id": string }; Returns: undefined
                           },
"set_vendor_bank_account":
{ Args: { "p_account_holder": string,"p_account_number": string,"p_bank_name": string,"p_vendor_id": string }; Returns: undefined
                           },
"submit_business_ad":
{ Args: { "p_ad_id": string }; Returns: undefined
                           },
"submit_business_for_review":
{ Args: { "p_business_id": string }; Returns: undefined
                           },
"submit_household":
{ Args: { "p_kk_number"?: string,"p_members": Json,"p_move_in_date": string,"p_occupancy": Database["public"]['Enums']["household_occupancy"],"p_unit_id": string }; Returns: string
                           },
"submit_payment":
{ Args: { "p_allocations"?: Json,"p_amount": number,"p_bill_ids": (string)[],"p_cash_account_id"?: string,"p_payment_id": string,"p_plan"?: Json,"p_proof_paths"?: (string)[],"p_sender_bank"?: string,"p_transfer_date": string,"p_unit_id": string }; Returns: string
                           },
"transfer_between_cash_accounts":
{ Args: { "p_amount": number,"p_date": string,"p_from": string,"p_note"?: string,"p_to": string }; Returns: undefined
                           },
"trigger_panic":
{ Args: { "p_accuracy"?: number,"p_client_request_id"?: string,"p_lat"?: number,"p_lng"?: number,"p_unit_id"?: string }; Returns: Json
                           },
"unregister_device_token":
{ Args: { "p_token": string }; Returns: undefined
                           },
"update_ad_settings":
{ Args: { "p_patch": Json }; Returns: undefined
                           },
"update_document":
{ Args: { "p_access_level": Database["public"]['Enums']["doc_access_level"],"p_access_roles": (Database["public"]['Enums']["app_role"])[],"p_description": string,"p_doc_date": string,"p_document_id": string,"p_folder_id": string,"p_tags": (string)[],"p_title": string }; Returns: undefined
                           },
"update_estate_contact":
{ Args: { "p_address": string,"p_city": string,"p_name": string,"p_security_post_phone": string }; Returns: undefined
                           },
"update_estate_role":
{ Args: { "p_base_roles": (Database["public"]['Enums']["app_role"])[],"p_description": string,"p_id": string,"p_name": string }; Returns: undefined
                           },
"update_finance_settings":
{ Args: { "p_patch": Json }; Returns: undefined
                           },
"update_household":
{ Args: { "p_household_id": string,"p_patch": Json }; Returns: undefined
                           },
"update_levy":
{ Args: { "p_amount": number,"p_audience_rt_ids"?: (string)[],"p_cash_account_id"?: string,"p_description": string,"p_due_date": string,"p_levy_id": string,"p_name": string }; Returns: undefined
                           },
"update_maintenance_ticket":
{ Args: { "p_assignee_id": string,"p_before_photo_paths": (string)[],"p_cost_estimate": number,"p_description": string,"p_facility_id": string,"p_priority": Database["public"]['Enums']["ticket_priority"],"p_scheduled_at": string,"p_ticket_id": string,"p_title": string,"p_vendor_id": string }; Returns: undefined
                           },
"update_report_status":
{ Args: { "p_note": string,"p_report_id": string,"p_status": Database["public"]['Enums']["report_status"] }; Returns: undefined
                           },
"update_rt":
{ Args: { "p_name": string,"p_rt_id": string }; Returns: undefined
                           },
"update_ticket_status":
{ Args: { "p_actual_cost"?: number,"p_after_photo_paths"?: (string)[],"p_note": string,"p_scheduled_at"?: string,"p_status": Database["public"]['Enums']["ticket_status"],"p_ticket_id": string }; Returns: undefined
                           },
"update_unit_billing_party":
{ Args: { "p_billing_party": Database["public"]['Enums']["billing_party"],"p_unit_id": string }; Returns: undefined
                           },
"upsert_billing_component":
{ Args: { "p_id": string,"p_is_active"?: boolean,"p_name": string,"p_sort_order"?: number }; Returns: string
                           },
"upsert_resident":
{ Args: { "p_household_id": string,"p_resident": Json }; Returns: string
                           },
"upsert_unit_owner":
{ Args: { "p_billing_party"?: Database["public"]['Enums']["billing_party"],"p_email"?: string,"p_full_name": string,"p_phone"?: string,"p_unit_id": string,"p_user_id"?: string }; Returns: string
                           },
"verify_household":
{ Args: { "p_decision": string,"p_household_id": string,"p_reason"?: string,"p_replace_household_id"?: string }; Returns: undefined
                           },
"verify_receipt_public":
{ Args: { "p_code": string,"p_ip"?: string }; Returns: Json
                           },
"visitor_check_in":
{ Args: { "p_token": string }; Returns: Json
                           },
"visitor_check_out":
{ Args: { "p_log_id": string }; Returns: undefined
                           },
"visitor_courier":
{ Args: { "p_note"?: string,"p_type": Database["public"]['Enums']["visitor_type"],"p_unit_id": string }; Returns: string
                           },
"visitor_host_decide":
{ Args: { "p_decision": Database["public"]['Enums']["host_decision"],"p_log_id": string }; Returns: undefined
                           },
"visitor_manual_entry":
{ Args: { "p_code": string,"p_confirm_pass_id"?: string }; Returns: Json
                           },
"visitor_security_decide":
{ Args: { "p_allow": boolean,"p_log_id": string,"p_note": string }; Returns: undefined
                           },
"visitor_walk_in":
{ Args: { "p_name": string,"p_photo_path"?: string,"p_plate"?: string,"p_purpose": string,"p_type": Database["public"]['Enums']["visitor_type"],"p_unit_id": string }; Returns: string
                           },
"void_cash_transaction":
{ Args: { "p_id": string,"p_reason": string }; Returns: undefined
                           },
"void_receipt":
{ Args: { "p_reason": string,"p_receipt_id": string }; Returns: string
                           },
"waive_bill":
{ Args: { "p_bill_id": string,"p_reason": string }; Returns: undefined
                           }
          }
          Enums: {
            "announcement_category": "general"|"finance"|"security"|"event"|"cleanliness"|"emergency"|"other","app_role": "super_admin"|"ketua_rw"|"ketua_rt"|"bendahara"|"sekretaris"|"koordinator_security"|"security","asset_condition": "good"|"fair"|"damaged"|"lost","asset_kind": "item"|"space","audience_type": "all"|"rts"|"blocks"|"roles","bill_status": "unpaid"|"pending_verification"|"waiver_pending"|"paid"|"waived"|"cancelled","bill_type": "ipl"|"levy"|"asset_rental"|"umkm_ad","billing_party": "owner"|"tenant","business_category": "food_beverage"|"snacks_cakes"|"services"|"fashion"|"crafts"|"health_beauty"|"electronics_repair"|"tutoring"|"other","business_status": "draft"|"pending_review"|"active"|"rejected"|"inactive","camera_visibility": "public"|"internal","cash_account_type": "bank"|"cash","cash_direction": "in"|"out","cash_tx_status": "pending_approval"|"posted"|"rejected"|"void","content_visibility": "private"|"public","contract_status": "draft"|"active"|"expired"|"terminated","device_platform": "android"|"web"|"ios_pwa","doc_access_level": "residents"|"board"|"restricted","event_category": "sports"|"gathering"|"religious"|"social"|"community_service"|"celebration"|"education"|"meeting"|"other","event_kind": "board_meeting"|"community_activity","event_status": "scheduled"|"cancelled"|"completed","facility_condition": "good"|"needs_attention"|"broken","facility_type": "park"|"road"|"street_light"|"drainage"|"security_post"|"community_hall"|"field"|"gate"|"water_pump"|"waste_bin"|"other","gender": "male"|"female","host_decision": "approved"|"rejected"|"security_decided","household_occupancy": "owner"|"tenant"|"owner_family"|"other","household_status": "pending_verification"|"verified"|"rejected"|"moved_out","loan_status": "requested"|"approved"|"rejected"|"borrowed"|"returned"|"cancelled"|"overdue","maintenance_interval": "weekly"|"monthly"|"quarterly"|"semiannual"|"yearly","occupancy_status": "owner_occupied"|"rented"|"vacant"|"renovation"|"not_handed_over","panic_stage": "initial"|"neighbors"|"escalation","panic_status": "active"|"acknowledged"|"resolved"|"false_alarm"|"cancelled","panic_type": "general"|"fire"|"crime"|"medical"|"other","payment_method": "transfer"|"cash"|"gateway"|"credit","payment_status": "pending"|"approved"|"rejected"|"cancelled","poll_status": "draft"|"open"|"closed"|"cancelled","poll_type": "single_choice"|"multiple_choice"|"yes_no","publish_status": "draft"|"scheduled"|"published"|"archived","relationship": "head"|"husband"|"wife"|"child"|"child_in_law"|"grandchild"|"parent"|"parent_in_law"|"sibling"|"other_relative"|"domestic_worker"|"other","report_category": "cleanliness"|"security"|"broken_facility"|"street_light"|"drainage"|"public_order"|"noise"|"animal"|"other","report_status": "new"|"in_progress"|"resolved"|"rejected","residency_status": "permanent"|"contract"|"staying_with"|"temporary","results_visibility": "after_close"|"live","rsvp_status": "yes"|"no"|"maybe","series_frequency": "weekly"|"monthly_by_date"|"monthly_by_weekday","shift_status": "scheduled"|"on_duty"|"completed"|"absent"|"cancelled","swap_status": "pending_peer"|"pending_coordinator"|"approved"|"rejected"|"cancelled","ticket_priority": "low"|"medium"|"high"|"urgent","ticket_status": "open"|"scheduled"|"in_progress"|"done"|"cancelled","vendor_category": "cleaning"|"security"|"electrical"|"landscaping"|"building_repair"|"waste_collection"|"water"|"other","vendor_status": "active"|"inactive"|"blocked","visitor_log_status": "awaiting_host"|"checked_in"|"checked_out"|"denied","visitor_pass_status": "active"|"used"|"expired"|"cancelled","visitor_type": "guest"|"family"|"courier"|"ride_hailing"|"worker"|"other","voting_right": "occupant"|"owner"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "announcement_category": ["general", "finance", "security", "event", "cleanliness", "emergency", "other"],"app_role": ["super_admin", "ketua_rw", "ketua_rt", "bendahara", "sekretaris", "koordinator_security", "security"],"asset_condition": ["good", "fair", "damaged", "lost"],"asset_kind": ["item", "space"],"audience_type": ["all", "rts", "blocks", "roles"],"bill_status": ["unpaid", "pending_verification", "waiver_pending", "paid", "waived", "cancelled"],"bill_type": ["ipl", "levy", "asset_rental", "umkm_ad"],"billing_party": ["owner", "tenant"],"business_category": ["food_beverage", "snacks_cakes", "services", "fashion", "crafts", "health_beauty", "electronics_repair", "tutoring", "other"],"business_status": ["draft", "pending_review", "active", "rejected", "inactive"],"camera_visibility": ["public", "internal"],"cash_account_type": ["bank", "cash"],"cash_direction": ["in", "out"],"cash_tx_status": ["pending_approval", "posted", "rejected", "void"],"content_visibility": ["private", "public"],"contract_status": ["draft", "active", "expired", "terminated"],"device_platform": ["android", "web", "ios_pwa"],"doc_access_level": ["residents", "board", "restricted"],"event_category": ["sports", "gathering", "religious", "social", "community_service", "celebration", "education", "meeting", "other"],"event_kind": ["board_meeting", "community_activity"],"event_status": ["scheduled", "cancelled", "completed"],"facility_condition": ["good", "needs_attention", "broken"],"facility_type": ["park", "road", "street_light", "drainage", "security_post", "community_hall", "field", "gate", "water_pump", "waste_bin", "other"],"gender": ["male", "female"],"host_decision": ["approved", "rejected", "security_decided"],"household_occupancy": ["owner", "tenant", "owner_family", "other"],"household_status": ["pending_verification", "verified", "rejected", "moved_out"],"loan_status": ["requested", "approved", "rejected", "borrowed", "returned", "cancelled", "overdue"],"maintenance_interval": ["weekly", "monthly", "quarterly", "semiannual", "yearly"],"occupancy_status": ["owner_occupied", "rented", "vacant", "renovation", "not_handed_over"],"panic_stage": ["initial", "neighbors", "escalation"],"panic_status": ["active", "acknowledged", "resolved", "false_alarm", "cancelled"],"panic_type": ["general", "fire", "crime", "medical", "other"],"payment_method": ["transfer", "cash", "gateway", "credit"],"payment_status": ["pending", "approved", "rejected", "cancelled"],"poll_status": ["draft", "open", "closed", "cancelled"],"poll_type": ["single_choice", "multiple_choice", "yes_no"],"publish_status": ["draft", "scheduled", "published", "archived"],"relationship": ["head", "husband", "wife", "child", "child_in_law", "grandchild", "parent", "parent_in_law", "sibling", "other_relative", "domestic_worker", "other"],"report_category": ["cleanliness", "security", "broken_facility", "street_light", "drainage", "public_order", "noise", "animal", "other"],"report_status": ["new", "in_progress", "resolved", "rejected"],"residency_status": ["permanent", "contract", "staying_with", "temporary"],"results_visibility": ["after_close", "live"],"rsvp_status": ["yes", "no", "maybe"],"series_frequency": ["weekly", "monthly_by_date", "monthly_by_weekday"],"shift_status": ["scheduled", "on_duty", "completed", "absent", "cancelled"],"swap_status": ["pending_peer", "pending_coordinator", "approved", "rejected", "cancelled"],"ticket_priority": ["low", "medium", "high", "urgent"],"ticket_status": ["open", "scheduled", "in_progress", "done", "cancelled"],"vendor_category": ["cleaning", "security", "electrical", "landscaping", "building_repair", "waste_collection", "water", "other"],"vendor_status": ["active", "inactive", "blocked"],"visitor_log_status": ["awaiting_host", "checked_in", "checked_out", "denied"],"visitor_pass_status": ["active", "used", "expired", "cancelled"],"visitor_type": ["guest", "family", "courier", "ride_hailing", "worker", "other"],"voting_right": ["occupant", "owner"]
          }
        }
} as const
