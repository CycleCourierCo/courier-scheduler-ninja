export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      allowed_fridays: {
        Row: {
          created_at: string
          created_by: string | null
          date: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          date: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      api_keys: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          key_hash: string
          key_name: string
          key_prefix: string
          last_used_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          key_hash: string
          key_name: string
          key_prefix: string
          last_used_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          key_hash?: string
          key_name?: string
          key_prefix?: string
          last_used_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_keys_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      api_request_logs: {
        Row: {
          api_key_id: string | null
          created_at: string
          duration_ms: number
          endpoint: string
          error_code: string | null
          id: string
          method: string
          status_code: number
          success: boolean
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          api_key_id?: string | null
          created_at?: string
          duration_ms?: number
          endpoint: string
          error_code?: string | null
          id?: string
          method: string
          status_code: number
          success?: boolean
          user_id?: string | null
        }
        Update: {
          api_key_id?: string | null
          created_at?: string
          duration_ms?: number
          endpoint?: string
          error_code?: string | null
          id?: string
          method?: string
          status_code?: number
          success?: boolean
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "api_request_logs_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      bicycle_inspections: {
        Row: {
          actual_bike_brand: string | null
          actual_bike_model: string | null
          actual_frame_size: string | null
          approval_email_sent_at: string | null
          approval_recipient: string | null
          approval_sent_to_at: string | null
          assigned_at: string | null
          assigned_by_id: string | null
          assigned_mechanic_id: string | null
          assigned_mechanic_name: string | null
          bike_brand: string | null
          bike_model: string | null
          bike_type: string | null
          created_at: string
          created_by_id: string | null
          created_by_name: string | null
          customer_address: Json | null
          customer_company: string | null
          customer_email: string | null
          customer_name: string | null
          customer_phone: string | null
          customer_size_note: string | null
          customer_size_responded_at: string | null
          customer_size_response: string | null
          drivetrain_degreased_at: string | null
          drivetrain_degreased_by_id: string | null
          drivetrain_degreased_by_name: string | null
          external_completed_at: string | null
          external_inspection_id: string | null
          external_provider: string | null
          external_report_url: string | null
          external_sent_at: string | null
          frame_cleaned_at: string | null
          frame_cleaned_by_id: string | null
          frame_cleaned_by_name: string | null
          frame_size: string | null
          id: string
          identity_checked_at: string | null
          identity_matches: boolean | null
          identity_notes: string | null
          identity_reviewed_at: string | null
          identity_reviewed_by_id: string | null
          identity_reviewed_by_name: string | null
          inspected_at: string | null
          inspected_by_id: string | null
          inspected_by_name: string | null
          inspection_type: string
          invoice_id: string | null
          invoice_number: string | null
          invoice_public_url: string | null
          invoice_skip_reason: string | null
          invoice_skipped_at: string | null
          invoice_skipped_by_id: string | null
          invoice_skipped_by_name: string | null
          invoice_url: string | null
          notes: string | null
          order_id: string | null
          reference: string | null
          released_by_id: string | null
          released_by_name: string | null
          released_to_customer_at: string | null
          report_generated_at: string | null
          report_url: string | null
          service_decision: string
          service_invoice_id: string | null
          service_invoice_number: string | null
          service_invoiced_at: string | null
          service_price_gbp: number | null
          status: string
          updated_at: string
          _inspection_booked_frame_size: string | null
        }
        ComputedFields: "_inspection_booked_frame_size"
        Insert: {
          actual_bike_brand?: string | null
          actual_bike_model?: string | null
          actual_frame_size?: string | null
          approval_email_sent_at?: string | null
          approval_recipient?: string | null
          approval_sent_to_at?: string | null
          assigned_at?: string | null
          assigned_by_id?: string | null
          assigned_mechanic_id?: string | null
          assigned_mechanic_name?: string | null
          bike_brand?: string | null
          bike_model?: string | null
          bike_type?: string | null
          created_at?: string
          created_by_id?: string | null
          created_by_name?: string | null
          customer_address?: Json | null
          customer_company?: string | null
          customer_email?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          customer_size_note?: string | null
          customer_size_responded_at?: string | null
          customer_size_response?: string | null
          drivetrain_degreased_at?: string | null
          drivetrain_degreased_by_id?: string | null
          drivetrain_degreased_by_name?: string | null
          external_completed_at?: string | null
          external_inspection_id?: string | null
          external_provider?: string | null
          external_report_url?: string | null
          external_sent_at?: string | null
          frame_cleaned_at?: string | null
          frame_cleaned_by_id?: string | null
          frame_cleaned_by_name?: string | null
          frame_size?: string | null
          id?: string
          identity_checked_at?: string | null
          identity_matches?: boolean | null
          identity_notes?: string | null
          identity_reviewed_at?: string | null
          identity_reviewed_by_id?: string | null
          identity_reviewed_by_name?: string | null
          inspected_at?: string | null
          inspected_by_id?: string | null
          inspected_by_name?: string | null
          inspection_type?: string
          invoice_id?: string | null
          invoice_number?: string | null
          invoice_public_url?: string | null
          invoice_skip_reason?: string | null
          invoice_skipped_at?: string | null
          invoice_skipped_by_id?: string | null
          invoice_skipped_by_name?: string | null
          invoice_url?: string | null
          notes?: string | null
          order_id?: string | null
          reference?: string | null
          released_by_id?: string | null
          released_by_name?: string | null
          released_to_customer_at?: string | null
          report_generated_at?: string | null
          report_url?: string | null
          service_decision?: string
          service_invoice_id?: string | null
          service_invoice_number?: string | null
          service_invoiced_at?: string | null
          service_price_gbp?: number | null
          status?: string
          updated_at?: string
        }
        Update: {
          actual_bike_brand?: string | null
          actual_bike_model?: string | null
          actual_frame_size?: string | null
          approval_email_sent_at?: string | null
          approval_recipient?: string | null
          approval_sent_to_at?: string | null
          assigned_at?: string | null
          assigned_by_id?: string | null
          assigned_mechanic_id?: string | null
          assigned_mechanic_name?: string | null
          bike_brand?: string | null
          bike_model?: string | null
          bike_type?: string | null
          created_at?: string
          created_by_id?: string | null
          created_by_name?: string | null
          customer_address?: Json | null
          customer_company?: string | null
          customer_email?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          customer_size_note?: string | null
          customer_size_responded_at?: string | null
          customer_size_response?: string | null
          drivetrain_degreased_at?: string | null
          drivetrain_degreased_by_id?: string | null
          drivetrain_degreased_by_name?: string | null
          external_completed_at?: string | null
          external_inspection_id?: string | null
          external_provider?: string | null
          external_report_url?: string | null
          external_sent_at?: string | null
          frame_cleaned_at?: string | null
          frame_cleaned_by_id?: string | null
          frame_cleaned_by_name?: string | null
          frame_size?: string | null
          id?: string
          identity_checked_at?: string | null
          identity_matches?: boolean | null
          identity_notes?: string | null
          identity_reviewed_at?: string | null
          identity_reviewed_by_id?: string | null
          identity_reviewed_by_name?: string | null
          inspected_at?: string | null
          inspected_by_id?: string | null
          inspected_by_name?: string | null
          inspection_type?: string
          invoice_id?: string | null
          invoice_number?: string | null
          invoice_public_url?: string | null
          invoice_skip_reason?: string | null
          invoice_skipped_at?: string | null
          invoice_skipped_by_id?: string | null
          invoice_skipped_by_name?: string | null
          invoice_url?: string | null
          notes?: string | null
          order_id?: string | null
          reference?: string | null
          released_by_id?: string | null
          released_by_name?: string | null
          released_to_customer_at?: string | null
          report_generated_at?: string | null
          report_url?: string | null
          service_decision?: string
          service_invoice_id?: string | null
          service_invoice_number?: string | null
          service_invoiced_at?: string | null
          service_price_gbp?: number | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bicycle_inspections_inspected_by_id_fkey"
            columns: ["inspected_by_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bicycle_inspections_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      bike_build_components: {
        Row: {
          added_by: string | null
          build_id: string
          category: string
          created_at: string
          id: string
          quantity: number
          slot: string | null
          stock_id: string | null
          unit_value: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          build_id: string
          category: string
          created_at?: string
          id?: string
          quantity?: number
          slot?: string | null
          stock_id?: string | null
          unit_value?: number | null
          updated_at?: string
        }
        Update: {
          added_by?: string | null
          build_id?: string
          category?: string
          created_at?: string
          id?: string
          quantity?: number
          slot?: string | null
          stock_id?: string | null
          unit_value?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bike_build_components_build_id_fkey"
            columns: ["build_id"]
            isOneToOne: false
            referencedRelation: "bike_builds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bike_build_components_stock_id_fkey"
            columns: ["stock_id"]
            isOneToOne: false
            referencedRelation: "warehouse_stock"
            referencedColumns: ["id"]
          },
        ]
      }
      bike_build_stage_log: {
        Row: {
          build_id: string
          changed_by: string | null
          created_at: string
          from_stage: Database["public"]["Enums"]["bike_build_stage"] | null
          id: string
          note: string | null
          to_stage: Database["public"]["Enums"]["bike_build_stage"]
        }
        ComputedFields: never
        Insert: {
          build_id: string
          changed_by?: string | null
          created_at?: string
          from_stage?: Database["public"]["Enums"]["bike_build_stage"] | null
          id?: string
          note?: string | null
          to_stage: Database["public"]["Enums"]["bike_build_stage"]
        }
        Update: {
          build_id?: string
          changed_by?: string | null
          created_at?: string
          from_stage?: Database["public"]["Enums"]["bike_build_stage"] | null
          id?: string
          note?: string | null
          to_stage?: Database["public"]["Enums"]["bike_build_stage"]
        }
        Relationships: [
          {
            foreignKeyName: "bike_build_stage_log_build_id_fkey"
            columns: ["build_id"]
            isOneToOne: false
            referencedRelation: "bike_builds"
            referencedColumns: ["id"]
          },
        ]
      }
      bike_build_template_items: {
        Row: {
          category: string
          created_at: string
          frame_size: string | null
          id: string
          notes: string | null
          quantity: number
          slot: string | null
          template_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          frame_size?: string | null
          id?: string
          notes?: string | null
          quantity?: number
          slot?: string | null
          template_id: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          frame_size?: string | null
          id?: string
          notes?: string | null
          quantity?: number
          slot?: string | null
          template_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bike_build_template_items_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "bike_build_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      bike_build_templates: {
        Row: {
          bike_brand: string | null
          bike_model: string | null
          bike_type: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          sku: string | null
          spec_notes: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bike_brand?: string | null
          bike_model?: string | null
          bike_type?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          sku?: string | null
          spec_notes?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          bike_brand?: string | null
          bike_model?: string | null
          bike_type?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          sku?: string | null
          spec_notes?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      bike_builds: {
        Row: {
          bike_brand: string | null
          bike_model: string | null
          bike_type: string | null
          built_at: string | null
          created_at: string
          created_by: string | null
          frame_size: string | null
          id: string
          invoice_number: string | null
          invoice_url: string | null
          invoiced_at: string | null
          labour_cost: number
          linked_stock_id: string | null
          name: string
          parts_total: number
          site_id: string | null
          sku: string | null
          spec_notes: string | null
          stage: Database["public"]["Enums"]["bike_build_stage"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bike_brand?: string | null
          bike_model?: string | null
          bike_type?: string | null
          built_at?: string | null
          created_at?: string
          created_by?: string | null
          frame_size?: string | null
          id?: string
          invoice_number?: string | null
          invoice_url?: string | null
          invoiced_at?: string | null
          labour_cost?: number
          linked_stock_id?: string | null
          name: string
          parts_total?: number
          site_id?: string | null
          sku?: string | null
          spec_notes?: string | null
          stage?: Database["public"]["Enums"]["bike_build_stage"]
          updated_at?: string
          user_id: string
        }
        Update: {
          bike_brand?: string | null
          bike_model?: string | null
          bike_type?: string | null
          built_at?: string | null
          created_at?: string
          created_by?: string | null
          frame_size?: string | null
          id?: string
          invoice_number?: string | null
          invoice_url?: string | null
          invoiced_at?: string | null
          labour_cost?: number
          linked_stock_id?: string | null
          name?: string
          parts_total?: number
          site_id?: string | null
          sku?: string | null
          spec_notes?: string | null
          stage?: Database["public"]["Enums"]["bike_build_stage"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bike_builds_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      bike_category_exports: {
        Row: {
          bike_count: number
          created_at: string
          emailed_at: string | null
          error: string | null
          file_path: string | null
          id: string
          order_count: number
          status: string
          updated_at: string
          week_end: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          bike_count?: number
          created_at?: string
          emailed_at?: string | null
          error?: string | null
          file_path?: string | null
          id?: string
          order_count?: number
          status?: string
          updated_at?: string
          week_end: string
          week_start: string
        }
        Update: {
          bike_count?: number
          created_at?: string
          emailed_at?: string | null
          error?: string | null
          file_path?: string | null
          id?: string
          order_count?: number
          status?: string
          updated_at?: string
          week_end?: string
          week_start?: string
        }
        Relationships: []
      }
      bike_damage_checks: {
        Row: {
          checked_by_id: string
          checked_by_name: string | null
          created_at: string
          id: string
          no_damage: boolean
          order_id: string
          photo_paths: string[]
        }
        ComputedFields: never
        Insert: {
          checked_by_id?: string
          checked_by_name?: string | null
          created_at?: string
          id?: string
          no_damage?: boolean
          order_id: string
          photo_paths?: string[]
        }
        Update: {
          checked_by_id?: string
          checked_by_name?: string | null
          created_at?: string
          id?: string
          no_damage?: boolean
          order_id?: string
          photo_paths?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "bike_damage_checks_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      bike_damage_marks: {
        Row: {
          bike_index: number
          context: string
          created_at: string
          created_by: string
          from_holder_id: string | null
          from_holder_name: string | null
          id: string
          marks: NonNullable<Json>
          notified_at: string | null
          order_id: string
          to_holder_id: string | null
          to_holder_name: string | null
          van_load_item_id: string | null
        }
        ComputedFields: never
        Insert: {
          bike_index?: number
          context: string
          created_at?: string
          created_by: string
          from_holder_id?: string | null
          from_holder_name?: string | null
          id?: string
          marks?: NonNullable<Json>
          notified_at?: string | null
          order_id: string
          to_holder_id?: string | null
          to_holder_name?: string | null
          van_load_item_id?: string | null
        }
        Update: {
          bike_index?: number
          context?: string
          created_at?: string
          created_by?: string
          from_holder_id?: string | null
          from_holder_name?: string | null
          id?: string
          marks?: NonNullable<Json>
          notified_at?: string | null
          order_id?: string
          to_holder_id?: string | null
          to_holder_name?: string | null
          van_load_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bike_damage_marks_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bike_damage_marks_van_load_item_id_fkey"
            columns: ["van_load_item_id"]
            isOneToOne: false
            referencedRelation: "van_load_items"
            referencedColumns: ["id"]
          },
        ]
      }
      bike_type_spaces: {
        Row: {
          bike_type: string
          spaces: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          bike_type: string
          spaces?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          bike_type?: string
          spaces?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      cancelled_invoice_reviews: {
        Row: {
          created_at: string
          id: string
          note: string | null
          order_id: string
          quickbooks_invoice_id: string
          resolved_at: string
          resolved_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          order_id: string
          quickbooks_invoice_id: string
          resolved_at?: string
          resolved_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          order_id?: string
          quickbooks_invoice_id?: string
          resolved_at?: string
          resolved_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cancelled_invoice_reviews_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      caz_charges: {
        Row: {
          charge: number
          created_at: string
          date: string
          dedupe_key: string
          driver_id: string | null
          exempt: boolean
          id: string
          paid_at: string | null
          paid_by: string | null
          timeslip_id: string | null
          vehicle_id: string | null
          zone_slug: string
        }
        ComputedFields: never
        Insert: {
          charge?: number
          created_at?: string
          date: string
          dedupe_key: string
          driver_id?: string | null
          exempt?: boolean
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          timeslip_id?: string | null
          vehicle_id?: string | null
          zone_slug: string
        }
        Update: {
          charge?: number
          created_at?: string
          date?: string
          dedupe_key?: string
          driver_id?: string | null
          exempt?: boolean
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          timeslip_id?: string | null
          vehicle_id?: string | null
          zone_slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "caz_charges_timeslip_id_fkey"
            columns: ["timeslip_id"]
            isOneToOne: false
            referencedRelation: "timeslips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caz_charges_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caz_charges_zone_slug_fkey"
            columns: ["zone_slug"]
            isOneToOne: false
            referencedRelation: "clean_air_zones"
            referencedColumns: ["slug"]
          },
        ]
      }
      caz_vehicle_exemptions: {
        Row: {
          created_at: string
          vehicle_id: string
          zone_slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          vehicle_id: string
          zone_slug: string
        }
        Update: {
          created_at?: string
          vehicle_id?: string
          zone_slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "caz_vehicle_exemptions_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caz_vehicle_exemptions_zone_slug_fkey"
            columns: ["zone_slug"]
            isOneToOne: false
            referencedRelation: "clean_air_zones"
            referencedColumns: ["slug"]
          },
        ]
      }
      claim_evidence_files: {
        Row: {
          claim_id: string
          file_name: string
          id: string
          kind: string
          label: string | null
          mime_type: string | null
          storage_path: string
          uploaded_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          claim_id: string
          file_name: string
          id?: string
          kind?: string
          label?: string | null
          mime_type?: string | null
          storage_path: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Update: {
          claim_id?: string
          file_name?: string
          id?: string
          kind?: string
          label?: string | null
          mime_type?: string | null
          storage_path?: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "claim_evidence_files_claim_id_fkey"
            columns: ["claim_id"]
            isOneToOne: false
            referencedRelation: "claims"
            referencedColumns: ["id"]
          },
        ]
      }
      claim_notes: {
        Row: {
          author_id: string | null
          author_name: string | null
          claim_id: string
          created_at: string
          id: string
          is_system: boolean
          note: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          author_name?: string | null
          claim_id: string
          created_at?: string
          id?: string
          is_system?: boolean
          note: string
        }
        Update: {
          author_id?: string | null
          author_name?: string | null
          claim_id?: string
          created_at?: string
          id?: string
          is_system?: boolean
          note?: string
        }
        Relationships: [
          {
            foreignKeyName: "claim_notes_claim_id_fkey"
            columns: ["claim_id"]
            isOneToOne: false
            referencedRelation: "claims"
            referencedColumns: ["id"]
          },
        ]
      }
      claim_ref_counters: {
        Row: {
          last_value: number
          year: number
        }
        ComputedFields: never
        Insert: {
          last_value?: number
          year: number
        }
        Update: {
          last_value?: number
          year?: number
        }
        Relationships: []
      }
      claim_status_log: {
        Row: {
          changed_at: string
          changed_by: string | null
          changed_by_name: string | null
          claim_id: string
          from_status: Database["public"]["Enums"]["claim_status"] | null
          id: string
          note: string | null
          to_status: Database["public"]["Enums"]["claim_status"]
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          claim_id: string
          from_status?: Database["public"]["Enums"]["claim_status"] | null
          id?: string
          note?: string | null
          to_status: Database["public"]["Enums"]["claim_status"]
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          claim_id?: string
          from_status?: Database["public"]["Enums"]["claim_status"] | null
          id?: string
          note?: string | null
          to_status?: Database["public"]["Enums"]["claim_status"]
        }
        Relationships: [
          {
            foreignKeyName: "claim_status_log_claim_id_fkey"
            columns: ["claim_id"]
            isOneToOne: false
            referencedRelation: "claims"
            referencedColumns: ["id"]
          },
        ]
      }
      claims: {
        Row: {
          assessor_appointed: boolean | null
          assessor_name: string | null
          betterment: boolean | null
          betterment_amount: number | null
          betterment_reason: string | null
          booking_ref: string
          claim_kind: string | null
          claim_ref: string | null
          created_at: string
          created_by: string | null
          damage_description: string | null
          damage_type: Database["public"]["Enums"]["claim_damage_type"] | null
          ev_booking_ref: boolean | null
          ev_delivery_note: boolean | null
          ev_delivery_photos: boolean | null
          ev_full_bike_photos: boolean | null
          ev_pre_collection_photos: boolean | null
          ev_proof_ownership: boolean | null
          ev_proof_value: boolean | null
          ev_repair_estimate: boolean | null
          ev_upgrade_details: boolean | null
          id: string
          internal_notes: string | null
          market_value: number | null
          notification_date: string | null
          offer_accepted: string | null
          offer_amount: number | null
          offer_date: string | null
          order_id: string
          payment_reference: string | null
          recommended_settlement: number | null
          recorded_at_delivery: string | null
          repair_quote: number | null
          settlement_notes: string | null
          settlement_override_reason: string | null
          status: Database["public"]["Enums"]["claim_status"]
          title_transferred: boolean | null
          updated_at: string
          within_timeframe: boolean | null
        }
        ComputedFields: never
        Insert: {
          assessor_appointed?: boolean | null
          assessor_name?: string | null
          betterment?: boolean | null
          betterment_amount?: number | null
          betterment_reason?: string | null
          booking_ref: string
          claim_kind?: string | null
          claim_ref?: string | null
          created_at?: string
          created_by?: string | null
          damage_description?: string | null
          damage_type?: Database["public"]["Enums"]["claim_damage_type"] | null
          ev_booking_ref?: boolean | null
          ev_delivery_note?: boolean | null
          ev_delivery_photos?: boolean | null
          ev_full_bike_photos?: boolean | null
          ev_pre_collection_photos?: boolean | null
          ev_proof_ownership?: boolean | null
          ev_proof_value?: boolean | null
          ev_repair_estimate?: boolean | null
          ev_upgrade_details?: boolean | null
          id?: string
          internal_notes?: string | null
          market_value?: number | null
          notification_date?: string | null
          offer_accepted?: string | null
          offer_amount?: number | null
          offer_date?: string | null
          order_id: string
          payment_reference?: string | null
          recommended_settlement?: number | null
          recorded_at_delivery?: string | null
          repair_quote?: number | null
          settlement_notes?: string | null
          settlement_override_reason?: string | null
          status?: Database["public"]["Enums"]["claim_status"]
          title_transferred?: boolean | null
          updated_at?: string
          within_timeframe?: boolean | null
        }
        Update: {
          assessor_appointed?: boolean | null
          assessor_name?: string | null
          betterment?: boolean | null
          betterment_amount?: number | null
          betterment_reason?: string | null
          booking_ref?: string
          claim_kind?: string | null
          claim_ref?: string | null
          created_at?: string
          created_by?: string | null
          damage_description?: string | null
          damage_type?: Database["public"]["Enums"]["claim_damage_type"] | null
          ev_booking_ref?: boolean | null
          ev_delivery_note?: boolean | null
          ev_delivery_photos?: boolean | null
          ev_full_bike_photos?: boolean | null
          ev_pre_collection_photos?: boolean | null
          ev_proof_ownership?: boolean | null
          ev_proof_value?: boolean | null
          ev_repair_estimate?: boolean | null
          ev_upgrade_details?: boolean | null
          id?: string
          internal_notes?: string | null
          market_value?: number | null
          notification_date?: string | null
          offer_accepted?: string | null
          offer_amount?: number | null
          offer_date?: string | null
          order_id?: string
          payment_reference?: string | null
          recommended_settlement?: number | null
          recorded_at_delivery?: string | null
          repair_quote?: number | null
          settlement_notes?: string | null
          settlement_override_reason?: string | null
          status?: Database["public"]["Enums"]["claim_status"]
          title_transferred?: boolean | null
          updated_at?: string
          within_timeframe?: boolean | null
        }
        Relationships: []
      }
      clean_air_zones: {
        Row: {
          daily_charge: number
          name: string
          pay_url: string | null
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          daily_charge?: number
          name: string
          pay_url?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          daily_charge?: number
          name?: string
          pay_url?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      contact_attempts: {
        Row: {
          channel: string
          created_at: string
          driver_id: string | null
          driver_name: string | null
          duration_s: number | null
          id: string
          leg_type: string | null
          order_id: string | null
          result: string | null
          saved_route_assignment_id: string | null
          started_at: string
          to_role: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          driver_id?: string | null
          driver_name?: string | null
          duration_s?: number | null
          id: string
          leg_type?: string | null
          order_id?: string | null
          result?: string | null
          saved_route_assignment_id?: string | null
          started_at: string
          to_role: string
        }
        Update: {
          channel?: string
          created_at?: string
          driver_id?: string | null
          driver_name?: string | null
          duration_s?: number | null
          id?: string
          leg_type?: string | null
          order_id?: string | null
          result?: string | null
          saved_route_assignment_id?: string | null
          started_at?: string
          to_role?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_attempts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_attempts_saved_route_assignment_id_fkey"
            columns: ["saved_route_assignment_id"]
            isOneToOne: false
            referencedRelation: "saved_route_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          city: string | null
          country: string | null
          created_at: string
          email: string | null
          id: string
          lat: number | null
          lon: number | null
          name: string
          notes: string | null
          phone: string | null
          postal_code: string | null
          state: string | null
          street: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          country?: string | null
          created_at?: string
          email?: string | null
          id?: string
          lat?: number | null
          lon?: number | null
          name: string
          notes?: string | null
          phone?: string | null
          postal_code?: string | null
          state?: string | null
          street?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          city?: string | null
          country?: string | null
          created_at?: string
          email?: string | null
          id?: string
          lat?: number | null
          lon?: number | null
          name?: string
          notes?: string | null
          phone?: string | null
          postal_code?: string | null
          state?: string | null
          street?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      cs_canned_responses: {
        Row: {
          auto_disabled_at: string | null
          auto_disabled_notified_at: string | null
          auto_disabled_reason: string | null
          auto_send_mode: string
          blocked_from_auto: boolean
          body: string
          category: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          keywords: string[]
          sort_order: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_disabled_at?: string | null
          auto_disabled_notified_at?: string | null
          auto_disabled_reason?: string | null
          auto_send_mode?: string
          blocked_from_auto?: boolean
          body: string
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          keywords?: string[]
          sort_order?: number
          title: string
          updated_at?: string
        }
        Update: {
          auto_disabled_at?: string | null
          auto_disabled_notified_at?: string | null
          auto_disabled_reason?: string | null
          auto_send_mode?: string
          blocked_from_auto?: boolean
          body?: string
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          keywords?: string[]
          sort_order?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      cs_canned_usage: {
        Row: {
          auto_sent: boolean
          conversation_id: string
          created_at: string
          flagged_at: string | null
          flagged_by: string | null
          flagged_wrong: boolean
          id: string
          inbound_message_id: string | null
          match_score: number
          outcome: string
          response_id: string
          runner_up_score: number
          sent_message_id: string | null
          similarity: number | null
          staff_id: string | null
        }
        ComputedFields: never
        Insert: {
          auto_sent?: boolean
          conversation_id: string
          created_at?: string
          flagged_at?: string | null
          flagged_by?: string | null
          flagged_wrong?: boolean
          id?: string
          inbound_message_id?: string | null
          match_score?: number
          outcome: string
          response_id: string
          runner_up_score?: number
          sent_message_id?: string | null
          similarity?: number | null
          staff_id?: string | null
        }
        Update: {
          auto_sent?: boolean
          conversation_id?: string
          created_at?: string
          flagged_at?: string | null
          flagged_by?: string | null
          flagged_wrong?: boolean
          id?: string
          inbound_message_id?: string | null
          match_score?: number
          outcome?: string
          response_id?: string
          runner_up_score?: number
          sent_message_id?: string | null
          similarity?: number | null
          staff_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cs_canned_usage_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "cs_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_canned_usage_inbound_message_id_fkey"
            columns: ["inbound_message_id"]
            isOneToOne: false
            referencedRelation: "cs_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_canned_usage_response_id_fkey"
            columns: ["response_id"]
            isOneToOne: false
            referencedRelation: "cs_canned_responses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_canned_usage_response_id_fkey"
            columns: ["response_id"]
            isOneToOne: false
            referencedRelation: "cs_canned_stats"
            referencedColumns: ["response_id"]
          },
          {
            foreignKeyName: "cs_canned_usage_sent_message_id_fkey"
            columns: ["sent_message_id"]
            isOneToOne: false
            referencedRelation: "cs_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_channel_endpoints: {
        Row: {
          address: string
          channel: string
          created_at: string
          id: string
          is_active: boolean
          label: string | null
        }
        ComputedFields: never
        Insert: {
          address: string
          channel: string
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string | null
        }
        Update: {
          address?: string
          channel?: string
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string | null
        }
        Relationships: []
      }
      cs_contacts: {
        Row: {
          channel: string
          created_at: string
          display_name: string | null
          handle: string
          id: string
          linked_user_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          display_name?: string | null
          handle: string
          id?: string
          linked_user_id?: string | null
          updated_at?: string
        }
        Update: {
          channel?: string
          created_at?: string
          display_name?: string | null
          handle?: string
          id?: string
          linked_user_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_contacts_linked_user_id_fkey"
            columns: ["linked_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_conversations: {
        Row: {
          ack_sent_at: string | null
          assigned_manually: boolean
          assignee_id: string | null
          auto_link_locked: boolean
          channel: string
          closed_at: string | null
          closure_email_sent_at: string | null
          contact_id: string
          created_at: string
          first_response_due_at: string | null
          has_delivery_problem: boolean
          id: string
          last_message_at: string
          last_message_preview: string | null
          linked_order_id: string | null
          next_response_due_at: string | null
          priority: Database["public"]["Enums"]["cs_priority"]
          queue_id: string | null
          snooze_until: string | null
          status: string
          subject: string | null
          suggested_order_ids: string[]
          ticket_ref: string | null
          unread_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ack_sent_at?: string | null
          assigned_manually?: boolean
          assignee_id?: string | null
          auto_link_locked?: boolean
          channel: string
          closed_at?: string | null
          closure_email_sent_at?: string | null
          contact_id: string
          created_at?: string
          first_response_due_at?: string | null
          has_delivery_problem?: boolean
          id?: string
          last_message_at?: string
          last_message_preview?: string | null
          linked_order_id?: string | null
          next_response_due_at?: string | null
          priority?: Database["public"]["Enums"]["cs_priority"]
          queue_id?: string | null
          snooze_until?: string | null
          status?: string
          subject?: string | null
          suggested_order_ids?: string[]
          ticket_ref?: string | null
          unread_count?: number
          updated_at?: string
        }
        Update: {
          ack_sent_at?: string | null
          assigned_manually?: boolean
          assignee_id?: string | null
          auto_link_locked?: boolean
          channel?: string
          closed_at?: string | null
          closure_email_sent_at?: string | null
          contact_id?: string
          created_at?: string
          first_response_due_at?: string | null
          has_delivery_problem?: boolean
          id?: string
          last_message_at?: string
          last_message_preview?: string | null
          linked_order_id?: string | null
          next_response_due_at?: string | null
          priority?: Database["public"]["Enums"]["cs_priority"]
          queue_id?: string | null
          snooze_until?: string | null
          status?: string
          subject?: string | null
          suggested_order_ids?: string[]
          ticket_ref?: string | null
          unread_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_conversations_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_conversations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cs_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_conversations_linked_order_id_fkey"
            columns: ["linked_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_conversations_queue_id_fkey"
            columns: ["queue_id"]
            isOneToOne: false
            referencedRelation: "cs_queues"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_messages: {
        Row: {
          attachments: NonNullable<Json>
          author_id: string | null
          body_html: string | null
          body_text: string | null
          conversation_id: string
          created_at: string
          delivery_events: NonNullable<Json>
          delivery_status: string | null
          direction: string
          email_message_id: string | null
          error: string | null
          external_id: string | null
          id: string
          in_reply_to: string | null
          is_automatic: boolean
          provider_message_id: string | null
          sent_via: string | null
          status: string
          system_event: string | null
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          author_id?: string | null
          body_html?: string | null
          body_text?: string | null
          conversation_id: string
          created_at?: string
          delivery_events?: NonNullable<Json>
          delivery_status?: string | null
          direction: string
          email_message_id?: string | null
          error?: string | null
          external_id?: string | null
          id?: string
          in_reply_to?: string | null
          is_automatic?: boolean
          provider_message_id?: string | null
          sent_via?: string | null
          status?: string
          system_event?: string | null
        }
        Update: {
          attachments?: NonNullable<Json>
          author_id?: string | null
          body_html?: string | null
          body_text?: string | null
          conversation_id?: string
          created_at?: string
          delivery_events?: NonNullable<Json>
          delivery_status?: string | null
          direction?: string
          email_message_id?: string | null
          error?: string | null
          external_id?: string | null
          id?: string
          in_reply_to?: string | null
          is_automatic?: boolean
          provider_message_id?: string | null
          sent_via?: string | null
          status?: string
          system_event?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cs_messages_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cs_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "cs_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_queue_members: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          queue_id: string
          sort_order: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          queue_id: string
          sort_order?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          queue_id?: string
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_queue_members_queue_id_fkey"
            columns: ["queue_id"]
            isOneToOne: false
            referencedRelation: "cs_queues"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_queue_slas: {
        Row: {
          created_at: string
          id: string
          priority: Database["public"]["Enums"]["cs_priority"]
          queue_id: string
          target_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          priority: Database["public"]["Enums"]["cs_priority"]
          queue_id: string
          target_minutes?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          priority?: Database["public"]["Enums"]["cs_priority"]
          queue_id?: string
          target_minutes?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_queue_slas_queue_id_fkey"
            columns: ["queue_id"]
            isOneToOne: false
            referencedRelation: "cs_queues"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_queues: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          is_default: boolean
          name: string
          rr_cursor: number
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_default?: boolean
          name: string
          rr_cursor?: number
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_default?: boolean
          name?: string
          rr_cursor?: number
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      cs_ticket_ref_counters: {
        Row: {
          last_value: number
          scope: string
        }
        ComputedFields: never
        Insert: {
          last_value?: number
          scope: string
        }
        Update: {
          last_value?: number
          scope?: string
        }
        Relationships: []
      }
      custom_email_sends: {
        Row: {
          created_at: string
          error: string | null
          id: string
          order_id: string
          send_after: string
          sent_at: string | null
          status: string
          template_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          id?: string
          order_id: string
          send_after?: string
          sent_at?: string | null
          status?: string
          template_id: string
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          order_id?: string
          send_after?: string
          sent_at?: string | null
          status?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_email_sends_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_email_sends_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_shopify_order_log: {
        Row: {
          created_at: string
          id: string
          line_item_sku: string | null
          linked_order_id: string | null
          message: string | null
          raw_payload: Json | null
          shop_domain: string | null
          shopify_order_id: string | null
          shopify_order_number: string | null
          status: string
          store_id: string | null
          user_id: string
          warehouse_stock_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          line_item_sku?: string | null
          linked_order_id?: string | null
          message?: string | null
          raw_payload?: Json | null
          shop_domain?: string | null
          shopify_order_id?: string | null
          shopify_order_number?: string | null
          status: string
          store_id?: string | null
          user_id: string
          warehouse_stock_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          line_item_sku?: string | null
          linked_order_id?: string | null
          message?: string | null
          raw_payload?: Json | null
          shop_domain?: string | null
          shopify_order_id?: string | null
          shopify_order_number?: string | null
          status?: string
          store_id?: string | null
          user_id?: string
          warehouse_stock_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_shopify_order_log_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "customer_shopify_stores"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_shopify_skus: {
        Row: {
          bike_type: string
          created_at: string
          id: string
          is_active: boolean
          sku: string
          store_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bike_type: string
          created_at?: string
          id?: string
          is_active?: boolean
          sku: string
          store_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          bike_type?: string
          created_at?: string
          id?: string
          is_active?: boolean
          sku?: string
          store_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_shopify_skus_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "customer_shopify_stores"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_shopify_stores: {
        Row: {
          access_token_vault_key: string
          created_at: string
          id: string
          is_active: boolean
          last_synced_at: string | null
          shop_domain: string
          updated_at: string
          user_id: string
          webhook_secret_vault_key: string
        }
        ComputedFields: never
        Insert: {
          access_token_vault_key: string
          created_at?: string
          id?: string
          is_active?: boolean
          last_synced_at?: string | null
          shop_domain: string
          updated_at?: string
          user_id: string
          webhook_secret_vault_key: string
        }
        Update: {
          access_token_vault_key?: string
          created_at?: string
          id?: string
          is_active?: boolean
          last_synced_at?: string | null
          shop_domain?: string
          updated_at?: string
          user_id?: string
          webhook_secret_vault_key?: string
        }
        Relationships: []
      }
      date_chase_log: {
        Row: {
          error: string | null
          id: string
          order_id: string
          sent_at: string
          sent_by: string | null
          side: string
          status: string
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          id?: string
          order_id: string
          sent_at?: string
          sent_by?: string | null
          side: string
          status: string
        }
        Update: {
          error?: string | null
          id?: string
          order_id?: string
          sent_at?: string
          sent_by?: string | null
          side?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "date_chase_log_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_proof_uploads: {
        Row: {
          captured_at: string
          created_at: string
          driver_id: string
          id: string
          order_id: string
          photo_paths: string[]
          signature_path: string | null
        }
        ComputedFields: never
        Insert: {
          captured_at: string
          created_at?: string
          driver_id: string
          id: string
          order_id: string
          photo_paths?: string[]
          signature_path?: string | null
        }
        Update: {
          captured_at?: string
          created_at?: string
          driver_id?: string
          id?: string
          order_id?: string
          photo_paths?: string[]
          signature_path?: string | null
        }
        Relationships: []
      }
      delivery_proofs: {
        Row: {
          captured_at: string
          created_at: string
          driver_id: string
          id: string
          lat: number | null
          lng: number | null
          note: string | null
          order_id: string
          photo_paths: string[]
          recipient_name: string | null
          signature_path: string | null
          stop_type: string
        }
        ComputedFields: never
        Insert: {
          captured_at?: string
          created_at?: string
          driver_id: string
          id?: string
          lat?: number | null
          lng?: number | null
          note?: string | null
          order_id: string
          photo_paths?: string[]
          recipient_name?: string | null
          signature_path?: string | null
          stop_type?: string
        }
        Update: {
          captured_at?: string
          created_at?: string
          driver_id?: string
          id?: string
          lat?: number | null
          lng?: number | null
          note?: string | null
          order_id?: string
          photo_paths?: string[]
          recipient_name?: string | null
          signature_path?: string | null
          stop_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_proofs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_ratings: {
        Row: {
          claimed_at: string | null
          comment: string | null
          commented_at: string | null
          contact_hash: string | null
          created_at: string
          delivered_at: string
          driver_name: string | null
          due_at: string
          email_sent_at: string | null
          escalated_at: string | null
          order_id: string
          rated_at: string | null
          rating: number | null
          skipped_reason: string | null
          token: string
          updated_at: string
          whatsapp_sent_at: string | null
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string | null
          comment?: string | null
          commented_at?: string | null
          contact_hash?: string | null
          created_at?: string
          delivered_at?: string
          driver_name?: string | null
          due_at: string
          email_sent_at?: string | null
          escalated_at?: string | null
          order_id: string
          rated_at?: string | null
          rating?: number | null
          skipped_reason?: string | null
          token?: string
          updated_at?: string
          whatsapp_sent_at?: string | null
        }
        Update: {
          claimed_at?: string | null
          comment?: string | null
          commented_at?: string | null
          contact_hash?: string | null
          created_at?: string
          delivered_at?: string
          driver_name?: string | null
          due_at?: string
          email_sent_at?: string | null
          escalated_at?: string | null
          order_id?: string
          rated_at?: string | null
          rating?: number | null
          skipped_reason?: string | null
          token?: string
          updated_at?: string
          whatsapp_sent_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      difficult_areas: {
        Row: {
          active: boolean
          created_at: string
          geom: unknown
          id: string
          max_route_hours: number
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          geom: unknown
          id?: string
          max_route_hours?: number
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          geom?: unknown
          id?: string
          max_route_hours?: number
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      divergent_webhook_events: {
        Row: {
          received_at: string
          webhook_id: string
        }
        ComputedFields: never
        Insert: {
          received_at?: string
          webhook_id: string
        }
        Update: {
          received_at?: string
          webhook_id?: string
        }
        Relationships: []
      }
      driver_absence_requests: {
        Row: {
          cancel_requested: boolean
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          decision_reason: string | null
          driver_id: string
          end_date: string
          id: string
          note: string | null
          start_date: string
          status: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cancel_requested?: boolean
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          driver_id: string
          end_date: string
          id?: string
          note?: string | null
          start_date: string
          status?: string
          type?: string
          updated_at?: string
        }
        Update: {
          cancel_requested?: boolean
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          driver_id?: string
          end_date?: string
          id?: string
          note?: string | null
          start_date?: string
          status?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      driver_availability_overrides: {
        Row: {
          created_at: string
          date: string
          driver_id: string
          end_time: string | null
          id: string
          is_available: boolean
          note: string | null
          start_time: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          driver_id: string
          end_time?: string | null
          id?: string
          is_available?: boolean
          note?: string | null
          start_time?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          date?: string
          driver_id?: string
          end_time?: string | null
          id?: string
          is_available?: boolean
          note?: string | null
          start_time?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      driver_bike_photos: {
        Row: {
          created_at: string
          driver_id: string | null
          driver_name: string | null
          id: string
          order_id: string
          part: string | null
          path: string
          section: string
          stage: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          driver_id?: string | null
          driver_name?: string | null
          id?: string
          order_id: string
          part?: string | null
          path: string
          section: string
          stage: string
        }
        Update: {
          created_at?: string
          driver_id?: string | null
          driver_name?: string | null
          id?: string
          order_id?: string
          part?: string | null
          path?: string
          section?: string
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_bike_photos_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_bike_photos_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_loading_attendance: {
        Row: {
          created_at: string
          date: string
          driver_id: string
          id: string
          marked_by: string | null
          marked_by_name: string | null
          on_time: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          driver_id: string
          id?: string
          marked_by?: string | null
          marked_by_name?: string | null
          on_time: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          date?: string
          driver_id?: string
          id?: string
          marked_by?: string | null
          marked_by_name?: string | null
          on_time?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_loading_attendance_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_photo_pin_attempts: {
        Row: {
          attempted_at: string
          id: string
          ip: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          id?: string
          ip: string
        }
        Update: {
          attempted_at?: string
          id?: string
          ip?: string
        }
        Relationships: []
      }
      driver_photo_pins: {
        Row: {
          created_at: string
          driver_id: string
          pin_hash: string
          set_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          driver_id: string
          pin_hash: string
          set_by?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          driver_id?: string
          pin_hash?: string
          set_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_photo_pins_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_positions: {
        Row: {
          accuracy: number | null
          driver_id: string
          id: number
          lat: number
          lng: number
          recorded_at: string
        }
        ComputedFields: never
        Insert: {
          accuracy?: number | null
          driver_id: string
          id?: never
          lat: number
          lng: number
          recorded_at?: string
        }
        Update: {
          accuracy?: number | null
          driver_id?: string
          id?: never
          lat?: number
          lng?: number
          recorded_at?: string
        }
        Relationships: []
      }
      driver_weekly_availability: {
        Row: {
          created_at: string
          driver_id: string
          end_time: string | null
          id: string
          is_available: boolean
          start_time: string | null
          updated_at: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          driver_id: string
          end_time?: string | null
          id?: string
          is_available?: boolean
          start_time?: string | null
          updated_at?: string
          weekday: number
        }
        Update: {
          created_at?: string
          driver_id?: string
          end_time?: string | null
          id?: string
          is_available?: boolean
          start_time?: string | null
          updated_at?: string
          weekday?: number
        }
        Relationships: []
      }
      email_delivery_events: {
        Row: {
          created_at: string
          email_type: string | null
          event_type: string
          id: string
          order_id: string | null
          payload: Json | null
          recipient: string | null
          resend_email_id: string | null
          side: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_type?: string | null
          event_type: string
          id?: string
          order_id?: string | null
          payload?: Json | null
          recipient?: string | null
          resend_email_id?: string | null
          side?: string | null
        }
        Update: {
          created_at?: string
          email_type?: string | null
          event_type?: string
          id?: string
          order_id?: string | null
          payload?: Json | null
          recipient?: string | null
          resend_email_id?: string | null
          side?: string | null
        }
        Relationships: []
      }
      email_template_versions: {
        Row: {
          created_at: string
          edited_by: string | null
          id: string
          snapshot: NonNullable<Json>
          template_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          edited_by?: string | null
          id?: string
          snapshot: NonNullable<Json>
          template_id: string
        }
        Update: {
          created_at?: string
          edited_by?: string | null
          id?: string
          snapshot?: NonNullable<Json>
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_template_versions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      email_templates: {
        Row: {
          audience: string
          bcc: string[]
          blocks: Json | null
          category: string
          cc: string[]
          created_at: string
          delay_minutes: number
          description: string | null
          enabled: boolean
          id: string
          is_custom: boolean
          key: string
          locked: boolean
          name: string
          preheader: string | null
          recipients: NonNullable<Json>
          sample_at: string | null
          sample_html: string | null
          sample_subject: string | null
          subject: string | null
          tested_at: string | null
          trigger_key: string | null
          trigger_label: string | null
          updated_at: string
          updated_by: string | null
          wording_mode: string
        }
        ComputedFields: never
        Insert: {
          audience?: string
          bcc?: string[]
          blocks?: Json | null
          category?: string
          cc?: string[]
          created_at?: string
          delay_minutes?: number
          description?: string | null
          enabled?: boolean
          id?: string
          is_custom?: boolean
          key: string
          locked?: boolean
          name: string
          preheader?: string | null
          recipients?: NonNullable<Json>
          sample_at?: string | null
          sample_html?: string | null
          sample_subject?: string | null
          subject?: string | null
          tested_at?: string | null
          trigger_key?: string | null
          trigger_label?: string | null
          updated_at?: string
          updated_by?: string | null
          wording_mode?: string
        }
        Update: {
          audience?: string
          bcc?: string[]
          blocks?: Json | null
          category?: string
          cc?: string[]
          created_at?: string
          delay_minutes?: number
          description?: string | null
          enabled?: boolean
          id?: string
          is_custom?: boolean
          key?: string
          locked?: boolean
          name?: string
          preheader?: string | null
          recipients?: NonNullable<Json>
          sample_at?: string | null
          sample_html?: string | null
          sample_subject?: string | null
          subject?: string | null
          tested_at?: string | null
          trigger_key?: string | null
          trigger_label?: string | null
          updated_at?: string
          updated_by?: string | null
          wording_mode?: string
        }
        Relationships: []
      }
      equipment_maintenance_logs: {
        Row: {
          cost: number | null
          created_at: string
          id: string
          next_due_at: string | null
          notes: string | null
          performed_at: string
          performed_by: string | null
          result: Database["public"]["Enums"]["equipment_maintenance_result"]
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          cost?: number | null
          created_at?: string
          id?: string
          next_due_at?: string | null
          notes?: string | null
          performed_at?: string
          performed_by?: string | null
          result?: Database["public"]["Enums"]["equipment_maintenance_result"]
          unit_id: string
        }
        Update: {
          cost?: number | null
          created_at?: string
          id?: string
          next_due_at?: string | null
          notes?: string | null
          performed_at?: string
          performed_by?: string | null
          result?: Database["public"]["Enums"]["equipment_maintenance_result"]
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "equipment_maintenance_logs_performed_by_fkey"
            columns: ["performed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_maintenance_logs_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "equipment_units"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment_movements: {
        Row: {
          from_assignment_kind:
            | Database["public"]["Enums"]["equipment_assignment_kind"]
            | null
          from_site_id: string | null
          from_user_id: string | null
          from_vehicle_id: string | null
          id: string
          moved_at: string
          moved_by: string | null
          notes: string | null
          to_assignment_kind:
            | Database["public"]["Enums"]["equipment_assignment_kind"]
            | null
          to_site_id: string | null
          to_user_id: string | null
          to_vehicle_id: string | null
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          from_assignment_kind?:
            | Database["public"]["Enums"]["equipment_assignment_kind"]
            | null
          from_site_id?: string | null
          from_user_id?: string | null
          from_vehicle_id?: string | null
          id?: string
          moved_at?: string
          moved_by?: string | null
          notes?: string | null
          to_assignment_kind?:
            | Database["public"]["Enums"]["equipment_assignment_kind"]
            | null
          to_site_id?: string | null
          to_user_id?: string | null
          to_vehicle_id?: string | null
          unit_id: string
        }
        Update: {
          from_assignment_kind?:
            | Database["public"]["Enums"]["equipment_assignment_kind"]
            | null
          from_site_id?: string | null
          from_user_id?: string | null
          from_vehicle_id?: string | null
          id?: string
          moved_at?: string
          moved_by?: string | null
          notes?: string | null
          to_assignment_kind?:
            | Database["public"]["Enums"]["equipment_assignment_kind"]
            | null
          to_site_id?: string | null
          to_user_id?: string | null
          to_vehicle_id?: string | null
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "equipment_movements_moved_by_fkey"
            columns: ["moved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_movements_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "equipment_units"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment_types: {
        Row: {
          category: string | null
          created_at: string
          default_site_id: string | null
          description: string | null
          id: string
          is_active: boolean
          maintenance_interval_days: number | null
          manufacturer: string | null
          model: string | null
          name: string
          requires_maintenance: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          default_site_id?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          maintenance_interval_days?: number | null
          manufacturer?: string | null
          model?: string | null
          name: string
          requires_maintenance?: boolean
          updated_at?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          default_site_id?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          maintenance_interval_days?: number | null
          manufacturer?: string | null
          model?: string | null
          name?: string
          requires_maintenance?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "equipment_types_default_site_id_fkey"
            columns: ["default_site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment_units: {
        Row: {
          asset_tag: string | null
          assigned_to_user_id: string | null
          assignment_kind:
            | Database["public"]["Enums"]["equipment_assignment_kind"]
            | null
          condition: Database["public"]["Enums"]["equipment_condition"]
          created_at: string
          equipment_type_id: string
          id: string
          last_maintenance_at: string | null
          next_maintenance_due: string | null
          notes: string | null
          purchase_cost: number | null
          purchase_date: string | null
          serial: string | null
          site_id: string | null
          status: Database["public"]["Enums"]["equipment_unit_status"]
          updated_at: string
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          asset_tag?: string | null
          assigned_to_user_id?: string | null
          assignment_kind?:
            | Database["public"]["Enums"]["equipment_assignment_kind"]
            | null
          condition?: Database["public"]["Enums"]["equipment_condition"]
          created_at?: string
          equipment_type_id: string
          id?: string
          last_maintenance_at?: string | null
          next_maintenance_due?: string | null
          notes?: string | null
          purchase_cost?: number | null
          purchase_date?: string | null
          serial?: string | null
          site_id?: string | null
          status?: Database["public"]["Enums"]["equipment_unit_status"]
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          asset_tag?: string | null
          assigned_to_user_id?: string | null
          assignment_kind?:
            | Database["public"]["Enums"]["equipment_assignment_kind"]
            | null
          condition?: Database["public"]["Enums"]["equipment_condition"]
          created_at?: string
          equipment_type_id?: string
          id?: string
          last_maintenance_at?: string | null
          next_maintenance_due?: string | null
          notes?: string | null
          purchase_cost?: number | null
          purchase_date?: string | null
          serial?: string | null
          site_id?: string | null
          status?: Database["public"]["Enums"]["equipment_unit_status"]
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "equipment_units_assigned_to_user_id_fkey"
            columns: ["assigned_to_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_units_equipment_type_id_fkey"
            columns: ["equipment_type_id"]
            isOneToOne: false
            referencedRelation: "equipment_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_units_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_units_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      failed_visit_rules: {
        Row: {
          active: boolean
          calls_to: string
          created_at: string
          customer_message: string
          gps: boolean
          label: string
          leg_type: string
          min_calls: number
          min_wait_s: number
          photo: string
          photo_label: string
          reason_code: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          calls_to?: string
          created_at?: string
          customer_message?: string
          gps?: boolean
          label: string
          leg_type: string
          min_calls?: number
          min_wait_s?: number
          photo?: string
          photo_label?: string
          reason_code: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          calls_to?: string
          created_at?: string
          customer_message?: string
          gps?: boolean
          label?: string
          leg_type?: string
          min_calls?: number
          min_wait_s?: number
          photo?: string
          photo_label?: string
          reason_code?: string
          sort_order?: number
        }
        Relationships: []
      }
      failed_visits: {
        Row: {
          accuracy_m: number | null
          arrived_at: string | null
          captured_at: string
          card_left: boolean
          created_at: string
          customer_channels: string[]
          customer_message: string
          customer_notified_at: string | null
          distance_m: number | null
          driver_id: string | null
          driver_name: string | null
          far_reason: string | null
          id: string
          lat: number | null
          leg_type: string
          lng: number | null
          neighbour_tried: boolean
          note: string | null
          order_id: string
          photo_paths: string[]
          reason_code: string
          reason_label: string
          reason_note: string | null
          route_date: string
          saved_route_assignment_id: string | null
          stop_number: number | null
          synced_at: string
          vehicle_id: string | null
          wait_s: number | null
        }
        ComputedFields: never
        Insert: {
          accuracy_m?: number | null
          arrived_at?: string | null
          captured_at: string
          card_left?: boolean
          created_at?: string
          customer_channels?: string[]
          customer_message?: string
          customer_notified_at?: string | null
          distance_m?: number | null
          driver_id?: string | null
          driver_name?: string | null
          far_reason?: string | null
          id: string
          lat?: number | null
          leg_type: string
          lng?: number | null
          neighbour_tried?: boolean
          note?: string | null
          order_id: string
          photo_paths?: string[]
          reason_code: string
          reason_label: string
          reason_note?: string | null
          route_date: string
          saved_route_assignment_id?: string | null
          stop_number?: number | null
          synced_at?: string
          vehicle_id?: string | null
          wait_s?: number | null
        }
        Update: {
          accuracy_m?: number | null
          arrived_at?: string | null
          captured_at?: string
          card_left?: boolean
          created_at?: string
          customer_channels?: string[]
          customer_message?: string
          customer_notified_at?: string | null
          distance_m?: number | null
          driver_id?: string | null
          driver_name?: string | null
          far_reason?: string | null
          id?: string
          lat?: number | null
          leg_type?: string
          lng?: number | null
          neighbour_tried?: boolean
          note?: string | null
          order_id?: string
          photo_paths?: string[]
          reason_code?: string
          reason_label?: string
          reason_note?: string | null
          route_date?: string
          saved_route_assignment_id?: string | null
          stop_number?: number | null
          synced_at?: string
          vehicle_id?: string | null
          wait_s?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "failed_visits_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "failed_visits_saved_route_assignment_id_fkey"
            columns: ["saved_route_assignment_id"]
            isOneToOne: false
            referencedRelation: "saved_route_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      fleet_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          changes: Json | null
          created_at: string
          id: string
          record_id: string | null
          table_name: string
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          changes?: Json | null
          created_at?: string
          id?: string
          record_id?: string | null
          table_name: string
          vehicle_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          changes?: Json | null
          created_at?: string
          id?: string
          record_id?: string | null
          table_name?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fleet_audit_log_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      fleet_eta_links: {
        Row: {
          closed_status: string | null
          created_at: string
          created_by: string | null
          expires_at: string
          registration: string
          route_date: string | null
          saved_route_id: string | null
          sent_to_email: string | null
          sent_to_phone: string | null
          stop_index: number | null
          token: string
        }
        ComputedFields: never
        Insert: {
          closed_status?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string
          registration: string
          route_date?: string | null
          saved_route_id?: string | null
          sent_to_email?: string | null
          sent_to_phone?: string | null
          stop_index?: number | null
          token?: string
        }
        Update: {
          closed_status?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string
          registration?: string
          route_date?: string | null
          saved_route_id?: string | null
          sent_to_email?: string | null
          sent_to_phone?: string | null
          stop_index?: number | null
          token?: string
        }
        Relationships: []
      }
      fleet_inspection_results: {
        Row: {
          category: string
          created_at: string
          defect_id: string | null
          id: string
          inspection_id: string
          is_tyre: boolean
          label: string
          reason: string | null
          result: string
          sort_order: number
          template_item_id: string | null
          tread_fl: number | null
          tread_fr: number | null
          tread_rl: number | null
          tread_rr: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          defect_id?: string | null
          id?: string
          inspection_id: string
          is_tyre?: boolean
          label: string
          reason?: string | null
          result?: string
          sort_order?: number
          template_item_id?: string | null
          tread_fl?: number | null
          tread_fr?: number | null
          tread_rl?: number | null
          tread_rr?: number | null
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          defect_id?: string | null
          id?: string
          inspection_id?: string
          is_tyre?: boolean
          label?: string
          reason?: string | null
          result?: string
          sort_order?: number
          template_item_id?: string | null
          tread_fl?: number | null
          tread_fr?: number | null
          tread_rl?: number | null
          tread_rr?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fleet_inspection_results_defect_id_fkey"
            columns: ["defect_id"]
            isOneToOne: false
            referencedRelation: "vehicle_issues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fleet_inspection_results_inspection_id_fkey"
            columns: ["inspection_id"]
            isOneToOne: false
            referencedRelation: "fleet_inspections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fleet_inspection_results_template_item_id_fkey"
            columns: ["template_item_id"]
            isOneToOne: false
            referencedRelation: "fleet_inspection_template_items"
            referencedColumns: ["id"]
          },
        ]
      }
      fleet_inspection_template_items: {
        Row: {
          active: boolean
          category: string
          created_at: string
          id: string
          is_tyre: boolean
          label: string
          sort_order: number
          template_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category: string
          created_at?: string
          id?: string
          is_tyre?: boolean
          label: string
          sort_order?: number
          template_id: string
        }
        Update: {
          active?: boolean
          category?: string
          created_at?: string
          id?: string
          is_tyre?: boolean
          label?: string
          sort_order?: number
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fleet_inspection_template_items_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "fleet_inspection_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      fleet_inspection_templates: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          inspection_type: string
          name: string
          requires_competent_inspector: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          inspection_type: string
          name: string
          requires_competent_inspector?: boolean
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          inspection_type?: string
          name?: string
          requires_competent_inspector?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      fleet_inspections: {
        Row: {
          correction_reason: string | null
          created_at: string
          created_by: string | null
          expected_checklist: Json | null
          finalised_at: string | null
          finalised_by: string | null
          id: string
          inspected_at: string
          inspection_type: string
          inspector_name: string | null
          inspector_organisation: string | null
          notes: string | null
          odometer_mi: number | null
          overall_result: string | null
          status: string
          supersedes_id: string | null
          template_id: string | null
          updated_at: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          correction_reason?: string | null
          created_at?: string
          created_by?: string | null
          expected_checklist?: Json | null
          finalised_at?: string | null
          finalised_by?: string | null
          id?: string
          inspected_at?: string
          inspection_type: string
          inspector_name?: string | null
          inspector_organisation?: string | null
          notes?: string | null
          odometer_mi?: number | null
          overall_result?: string | null
          status?: string
          supersedes_id?: string | null
          template_id?: string | null
          updated_at?: string
          vehicle_id: string
        }
        Update: {
          correction_reason?: string | null
          created_at?: string
          created_by?: string | null
          expected_checklist?: Json | null
          finalised_at?: string | null
          finalised_by?: string | null
          id?: string
          inspected_at?: string
          inspection_type?: string
          inspector_name?: string | null
          inspector_organisation?: string | null
          notes?: string | null
          odometer_mi?: number | null
          overall_result?: string | null
          status?: string
          supersedes_id?: string | null
          template_id?: string | null
          updated_at?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fleet_inspections_supersedes_id_fkey"
            columns: ["supersedes_id"]
            isOneToOne: false
            referencedRelation: "fleet_inspections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fleet_inspections_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "fleet_inspection_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fleet_inspections_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      fleet_integration_tokens: {
        Row: {
          fetched_at: string
          provider: string
          token: string
        }
        ComputedFields: never
        Insert: {
          fetched_at?: string
          provider: string
          token: string
        }
        Update: {
          fetched_at?: string
          provider?: string
          token?: string
        }
        Relationships: []
      }
      fleet_position_history: {
        Row: {
          id: number
          ignition: boolean | null
          lat: number
          lon: number
          recorded_at: string
          registration: string
          speed: number | null
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: number
          ignition?: boolean | null
          lat: number
          lon: number
          recorded_at?: string
          registration: string
          speed?: number | null
          vehicle_id?: string | null
        }
        Update: {
          id?: number
          ignition?: boolean | null
          lat?: number
          lon?: number
          recorded_at?: string
          registration?: string
          speed?: number | null
          vehicle_id?: string | null
        }
        Relationships: []
      }
      fleet_repair_jobs: {
        Row: {
          booked_for: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          defect_id: string | null
          description: string | null
          final_cost: number | null
          id: string
          interval_id: string | null
          invoice_path: string | null
          invoice_ref: string | null
          labour_cost: number | null
          odometer_mi: number | null
          parts_cost: number | null
          provider_id: string | null
          quoted_cost: number | null
          status: string
          title: string
          updated_at: string
          vat: number | null
          vehicle_id: string
          verified_at: string | null
          verified_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          booked_for?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          defect_id?: string | null
          description?: string | null
          final_cost?: number | null
          id?: string
          interval_id?: string | null
          invoice_path?: string | null
          invoice_ref?: string | null
          labour_cost?: number | null
          odometer_mi?: number | null
          parts_cost?: number | null
          provider_id?: string | null
          quoted_cost?: number | null
          status?: string
          title: string
          updated_at?: string
          vat?: number | null
          vehicle_id: string
          verified_at?: string | null
          verified_by_name?: string | null
        }
        Update: {
          booked_for?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          defect_id?: string | null
          description?: string | null
          final_cost?: number | null
          id?: string
          interval_id?: string | null
          invoice_path?: string | null
          invoice_ref?: string | null
          labour_cost?: number | null
          odometer_mi?: number | null
          parts_cost?: number | null
          provider_id?: string | null
          quoted_cost?: number | null
          status?: string
          title?: string
          updated_at?: string
          vat?: number | null
          vehicle_id?: string
          verified_at?: string | null
          verified_by_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fleet_repair_jobs_defect_id_fkey"
            columns: ["defect_id"]
            isOneToOne: false
            referencedRelation: "vehicle_issues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fleet_repair_jobs_interval_id_fkey"
            columns: ["interval_id"]
            isOneToOne: false
            referencedRelation: "vehicle_maintenance_intervals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fleet_repair_jobs_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "fleet_repair_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fleet_repair_jobs_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      fleet_repair_providers: {
        Row: {
          active: boolean
          address: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          address?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      fleet_route_warning_acks: {
        Row: {
          acknowledged_by: string
          context: string
          created_at: string
          id: string
          vehicle_id: string
          warning_codes: string[]
        }
        ComputedFields: never
        Insert: {
          acknowledged_by?: string
          context: string
          created_at?: string
          id?: string
          vehicle_id: string
          warning_codes?: string[]
        }
        Update: {
          acknowledged_by?: string
          context?: string
          created_at?: string
          id?: string
          vehicle_id?: string
          warning_codes?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "fleet_route_warning_acks_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      fleet_service_interval_defaults: {
        Row: {
          created_at: string
          custom_name: string | null
          id: string
          interval_miles: number | null
          interval_months: number | null
          position:
            | Database["public"]["Enums"]["vehicle_service_position"]
            | null
          service_type: Database["public"]["Enums"]["vehicle_service_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          custom_name?: string | null
          id?: string
          interval_miles?: number | null
          interval_months?: number | null
          position?:
            | Database["public"]["Enums"]["vehicle_service_position"]
            | null
          service_type: Database["public"]["Enums"]["vehicle_service_type"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          custom_name?: string | null
          id?: string
          interval_miles?: number | null
          interval_months?: number | null
          position?:
            | Database["public"]["Enums"]["vehicle_service_position"]
            | null
          service_type?: Database["public"]["Enums"]["vehicle_service_type"]
          updated_at?: string
        }
        Relationships: []
      }
      fleet_settings: {
        Row: {
          id: number
          inspection_frequency_days: number
          mileage_margin_mi: number
          reminder_days: number[]
          tread_warn_mm: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          inspection_frequency_days?: number
          mileage_margin_mi?: number
          reminder_days?: number[]
          tread_warn_mm?: number
          updated_at?: string
        }
        Update: {
          id?: number
          inspection_frequency_days?: number
          mileage_margin_mi?: number
          reminder_days?: number[]
          tread_warn_mm?: number
          updated_at?: string
        }
        Relationships: []
      }
      fleet_snapped_paths: {
        Row: {
          last_point_at: string
          path_date: string
          points: NonNullable<Json>
          registration: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          last_point_at: string
          path_date: string
          points?: NonNullable<Json>
          registration: string
          updated_at?: string
        }
        Update: {
          last_point_at?: string
          path_date?: string
          points?: NonNullable<Json>
          registration?: string
          updated_at?: string
        }
        Relationships: []
      }
      fleet_tyres: {
        Row: {
          brand: string | null
          cost: number | null
          created_at: string
          fitted_date: string | null
          fitted_odometer_mi: number | null
          id: string
          last_inspected_at: string | null
          last_tread_mm: number | null
          model: string | null
          notes: string | null
          position: string
          removal_reason: string | null
          removed_date: string | null
          size: string | null
          supplier: string | null
          updated_at: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          cost?: number | null
          created_at?: string
          fitted_date?: string | null
          fitted_odometer_mi?: number | null
          id?: string
          last_inspected_at?: string | null
          last_tread_mm?: number | null
          model?: string | null
          notes?: string | null
          position: string
          removal_reason?: string | null
          removed_date?: string | null
          size?: string | null
          supplier?: string | null
          updated_at?: string
          vehicle_id: string
        }
        Update: {
          brand?: string | null
          cost?: number | null
          created_at?: string
          fitted_date?: string | null
          fitted_odometer_mi?: number | null
          id?: string
          last_inspected_at?: string | null
          last_tread_mm?: number | null
          model?: string | null
          notes?: string | null
          position?: string
          removal_reason?: string | null
          removed_date?: string | null
          size?: string | null
          supplier?: string | null
          updated_at?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fleet_tyres_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      fuel_analysis_settings: {
        Row: {
          duplicate_fill_window_hours: number
          expected_mpg_max: number
          expected_mpg_min: number
          id: string
          max_litres_per_fill: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          duplicate_fill_window_hours?: number
          expected_mpg_max?: number
          expected_mpg_min?: number
          id?: string
          max_litres_per_fill?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          duplicate_fill_window_hours?: number
          expected_mpg_max?: number
          expected_mpg_min?: number
          id?: string
          max_litres_per_fill?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fuel_anomaly_dismissals: {
        Row: {
          created_at: string
          dismissed_by: string | null
          id: string
          note: string | null
          scope_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dismissed_by?: string | null
          id?: string
          note?: string | null
          scope_key: string
        }
        Update: {
          created_at?: string
          dismissed_by?: string | null
          id?: string
          note?: string | null
          scope_key?: string
        }
        Relationships: []
      }
      fuel_card_settings: {
        Row: {
          id: string
          price_per_litre: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          price_per_litre: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          price_per_litre?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fuel_card_weekly_prices: {
        Row: {
          card_id: string
          created_at: string
          entered_by: string | null
          id: string
          price_per_litre: number
          updated_at: string
          week_end: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          card_id: string
          created_at?: string
          entered_by?: string | null
          id?: string
          price_per_litre: number
          updated_at?: string
          week_end: string
          week_start: string
        }
        Update: {
          card_id?: string
          created_at?: string
          entered_by?: string | null
          id?: string
          price_per_litre?: number
          updated_at?: string
          week_end?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "fuel_card_weekly_prices_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "fuel_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      fuel_cards: {
        Row: {
          card_name: string
          created_at: string
          id: string
          is_active: boolean
          needs_weekly_price: boolean
          price_per_litre: number
          updated_at: string
          updated_by: string | null
          week_end_dow: number
          week_start_dow: number
        }
        ComputedFields: never
        Insert: {
          card_name: string
          created_at?: string
          id?: string
          is_active?: boolean
          needs_weekly_price?: boolean
          price_per_litre: number
          updated_at?: string
          updated_by?: string | null
          week_end_dow?: number
          week_start_dow?: number
        }
        Update: {
          card_name?: string
          created_at?: string
          id?: string
          is_active?: boolean
          needs_weekly_price?: boolean
          price_per_litre?: number
          updated_at?: string
          updated_by?: string | null
          week_end_dow?: number
          week_start_dow?: number
        }
        Relationships: []
      }
      fuel_invoices: {
        Row: {
          account_number: string | null
          created_at: string
          currency: string
          due_date: string | null
          file_path: string | null
          gross_total: number
          id: string
          invoice_date: string | null
          invoice_number: string
          net_total: number
          parsed_row_count: number
          supplier: string
          updated_at: string
          uploaded_by: string | null
          vat_total: number
        }
        ComputedFields: never
        Insert: {
          account_number?: string | null
          created_at?: string
          currency?: string
          due_date?: string | null
          file_path?: string | null
          gross_total?: number
          id?: string
          invoice_date?: string | null
          invoice_number: string
          net_total?: number
          parsed_row_count?: number
          supplier?: string
          updated_at?: string
          uploaded_by?: string | null
          vat_total?: number
        }
        Update: {
          account_number?: string | null
          created_at?: string
          currency?: string
          due_date?: string | null
          file_path?: string | null
          gross_total?: number
          id?: string
          invoice_date?: string | null
          invoice_number?: string
          net_total?: number
          parsed_row_count?: number
          supplier?: string
          updated_at?: string
          uploaded_by?: string | null
          vat_total?: number
        }
        Relationships: []
      }
      fuel_price_reminder_log: {
        Row: {
          card_id: string
          id: string
          kind: string
          sent_at: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          card_id: string
          id?: string
          kind: string
          sent_at?: string
          week_start: string
        }
        Update: {
          card_id?: string
          id?: string
          kind?: string
          sent_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "fuel_price_reminder_log_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "fuel_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      fuel_price_reminder_settings: {
        Row: {
          extra_emails: string[]
          id: number
          reminder_dow: number
          updated_at: string
          updated_by: string | null
          whatsapp_numbers: string[]
        }
        ComputedFields: never
        Insert: {
          extra_emails?: string[]
          id?: number
          reminder_dow?: number
          updated_at?: string
          updated_by?: string | null
          whatsapp_numbers?: string[]
        }
        Update: {
          extra_emails?: string[]
          id?: number
          reminder_dow?: number
          updated_at?: string
          updated_by?: string | null
          whatsapp_numbers?: string[]
        }
        Relationships: []
      }
      fuel_station_cache: {
        Row: {
          address: string | null
          brand: string
          cached_at: string
          diesel_price: number | null
          id: string
          last_updated: string | null
          latitude: number
          longitude: number
          name: string
          node_id: string
          postcode: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          brand?: string
          cached_at?: string
          diesel_price?: number | null
          id?: string
          last_updated?: string | null
          latitude: number
          longitude: number
          name?: string
          node_id: string
          postcode?: string | null
        }
        Update: {
          address?: string | null
          brand?: string
          cached_at?: string
          diesel_price?: number | null
          id?: string
          last_updated?: string | null
          latitude?: number
          longitude?: number
          name?: string
          node_id?: string
          postcode?: string | null
        }
        Relationships: []
      }
      fuel_transactions: {
        Row: {
          card_label: string | null
          corrected_at: string | null
          corrected_by: string | null
          correction_note: string | null
          created_at: string
          gross_amount: number
          id: string
          invoice_id: string
          net_amount: number
          normalised_reg: string | null
          odometer: number | null
          product: string | null
          quantity_litres: number
          raw_vehicle_id: string | null
          site_name: string | null
          trx_date: string
          trx_reference: string | null
          trx_time: string | null
          unit_price: number | null
          vat_amount: number
          vat_rate: number | null
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          card_label?: string | null
          corrected_at?: string | null
          corrected_by?: string | null
          correction_note?: string | null
          created_at?: string
          gross_amount?: number
          id?: string
          invoice_id: string
          net_amount?: number
          normalised_reg?: string | null
          odometer?: number | null
          product?: string | null
          quantity_litres?: number
          raw_vehicle_id?: string | null
          site_name?: string | null
          trx_date: string
          trx_reference?: string | null
          trx_time?: string | null
          unit_price?: number | null
          vat_amount?: number
          vat_rate?: number | null
          vehicle_id?: string | null
        }
        Update: {
          card_label?: string | null
          corrected_at?: string | null
          corrected_by?: string | null
          correction_note?: string | null
          created_at?: string
          gross_amount?: number
          id?: string
          invoice_id?: string
          net_amount?: number
          normalised_reg?: string | null
          odometer?: number | null
          product?: string | null
          quantity_litres?: number
          raw_vehicle_id?: string | null
          site_name?: string | null
          trx_date?: string
          trx_reference?: string | null
          trx_time?: string | null
          unit_price?: number | null
          vat_amount?: number
          vat_rate?: number | null
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fuel_transactions_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "fuel_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fuel_transactions_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      fuel_vehicle_aliases: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          ignored: boolean
          normalised_alias: string
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          ignored?: boolean
          normalised_alias: string
          vehicle_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          ignored?: boolean
          normalised_alias?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fuel_vehicle_aliases_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      handover_checks: {
        Row: {
          bike_index: number
          checked_at: string
          driver_id: string
          id: string
          items: NonNullable<Json>
          order_id: string
          stage: string
          van_load_item_id: string | null
        }
        ComputedFields: never
        Insert: {
          bike_index?: number
          checked_at?: string
          driver_id: string
          id?: string
          items?: NonNullable<Json>
          order_id: string
          stage: string
          van_load_item_id?: string | null
        }
        Update: {
          bike_index?: number
          checked_at?: string
          driver_id?: string
          id?: string
          items?: NonNullable<Json>
          order_id?: string
          stage?: string
          van_load_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "handover_checks_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "handover_checks_van_load_item_id_fkey"
            columns: ["van_load_item_id"]
            isOneToOne: false
            referencedRelation: "van_load_items"
            referencedColumns: ["id"]
          },
        ]
      }
      holidays: {
        Row: {
          created_at: string
          created_by: string | null
          date: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          date: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "holidays_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inspection_chases: {
        Row: {
          automatic: boolean
          created_at: string
          days_in_stage: number | null
          id: string
          order_id: string
          sent_by_id: string | null
          sent_by_name: string | null
          sent_to: string | null
          stage: string
        }
        ComputedFields: never
        Insert: {
          automatic?: boolean
          created_at?: string
          days_in_stage?: number | null
          id?: string
          order_id: string
          sent_by_id?: string | null
          sent_by_name?: string | null
          sent_to?: string | null
          stage: string
        }
        Update: {
          automatic?: boolean
          created_at?: string
          days_in_stage?: number | null
          id?: string
          order_id?: string
          sent_by_id?: string | null
          sent_by_name?: string | null
          sent_to?: string | null
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "inspection_chases_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      inspection_checklist_drafts: {
        Row: {
          created_at: string
          draft: NonNullable<Json>
          saved_by_id: string
          saved_by_name: string | null
          subject_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          draft: NonNullable<Json>
          saved_by_id?: string
          saved_by_name?: string | null
          subject_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          draft?: NonNullable<Json>
          saved_by_id?: string
          saved_by_name?: string | null
          subject_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      inspection_comments: {
        Row: {
          author_id: string
          author_name: string
          comment: string
          created_at: string
          id: string
          inspection_id: string | null
          order_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          author_name: string
          comment: string
          created_at?: string
          id?: string
          inspection_id?: string | null
          order_id: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          author_name?: string
          comment?: string
          created_at?: string
          id?: string
          inspection_id?: string | null
          order_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inspection_comments_inspection_id_fkey"
            columns: ["inspection_id"]
            isOneToOne: false
            referencedRelation: "bicycle_inspections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspection_comments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      inspection_invoice_batches: {
        Row: {
          created_at: string
          id: string
          inspection_id: string
          invoice_id: string | null
          invoice_number: string | null
          issue_ids: string[]
          payer: string
          snapshot: NonNullable<Json>
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          inspection_id: string
          invoice_id?: string | null
          invoice_number?: string | null
          issue_ids: string[]
          payer: string
          snapshot: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          inspection_id?: string
          invoice_id?: string | null
          invoice_number?: string | null
          issue_ids?: string[]
          payer?: string
          snapshot?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inspection_invoice_batches_inspection_id_fkey"
            columns: ["inspection_id"]
            isOneToOne: false
            referencedRelation: "bicycle_inspections"
            referencedColumns: ["id"]
          },
        ]
      }
      inspection_issue_photos: {
        Row: {
          created_at: string
          id: string
          issue_id: string
          path: string
          uploaded_by_id: string
          uploaded_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          issue_id: string
          path: string
          uploaded_by_id?: string
          uploaded_by_name?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          issue_id?: string
          path?: string
          uploaded_by_id?: string
          uploaded_by_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inspection_issue_photos_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "inspection_issues"
            referencedColumns: ["id"]
          },
        ]
      }
      inspection_issue_supplier_parts: {
        Row: {
          created_at: string
          created_by: string | null
          created_by_name: string | null
          issue_id: string
          part_name: string
          product_code: string
          qty: number
          srp: number | null
          supplier_id: string | null
          supplier_name: string
          supplier_price_id: string | null
          trade_price: number
          updated_at: string
          vat_exempt: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          issue_id: string
          part_name: string
          product_code: string
          qty: number
          srp?: number | null
          supplier_id?: string | null
          supplier_name: string
          supplier_price_id?: string | null
          trade_price: number
          updated_at?: string
          vat_exempt?: boolean
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          issue_id?: string
          part_name?: string
          product_code?: string
          qty?: number
          srp?: number | null
          supplier_id?: string | null
          supplier_name?: string
          supplier_price_id?: string | null
          trade_price?: number
          updated_at?: string
          vat_exempt?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "inspection_issue_supplier_parts_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: true
            referencedRelation: "inspection_issues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspection_issue_supplier_parts_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "parts_suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspection_issue_supplier_parts_supplier_price_id_fkey"
            columns: ["supplier_price_id"]
            isOneToOne: false
            referencedRelation: "parts_supplier_prices"
            referencedColumns: ["id"]
          },
        ]
      }
      inspection_issues: {
        Row: {
          billing_party: string
          created_at: string
          customer_responded_at: string | null
          customer_response: string | null
          decline_notified_at: string | null
          estimated_cost: number | null
          external_fault_id: string | null
          external_synced_at: string | null
          id: string
          inspection_id: string
          inventory_item_id: string | null
          inventory_qty: number | null
          inventory_state: string | null
          invoice_id: string | null
          invoice_number: string | null
          invoice_public_url: string | null
          invoice_url: string | null
          invoiced_at: string | null
          invoiced_by_id: string | null
          invoiced_by_name: string | null
          issue_description: string
          labour_cost: number | null
          offered_to_receiver_at: string | null
          offered_to_receiver_by_id: string | null
          offered_to_receiver_by_name: string | null
          order_id: string | null
          part_name: string | null
          part_number: string | null
          part_spec: string | null
          parts_arrived: boolean
          parts_arrived_at: string | null
          parts_arrived_by_id: string | null
          parts_arrived_by_name: string | null
          parts_cost: number | null
          parts_in_stock: boolean
          parts_in_stock_at: string | null
          parts_in_stock_by_id: string | null
          parts_in_stock_by_name: string | null
          parts_ordered: boolean
          parts_ordered_at: string | null
          parts_ordered_by_id: string | null
          parts_ordered_by_name: string | null
          priced_at: string | null
          priced_by_id: string | null
          priced_by_name: string | null
          receiver_approved_at: string | null
          receiver_approved_source: string | null
          receiver_confirmation_sent_at: string | null
          receiver_declined_at: string | null
          repair_id: string | null
          requested_by_id: string
          requested_by_name: string
          resolved_at: string | null
          resolved_by_id: string | null
          resolved_by_name: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_party?: string
          created_at?: string
          customer_responded_at?: string | null
          customer_response?: string | null
          decline_notified_at?: string | null
          estimated_cost?: number | null
          external_fault_id?: string | null
          external_synced_at?: string | null
          id?: string
          inspection_id: string
          inventory_item_id?: string | null
          inventory_qty?: number | null
          inventory_state?: string | null
          invoice_id?: string | null
          invoice_number?: string | null
          invoice_public_url?: string | null
          invoice_url?: string | null
          invoiced_at?: string | null
          invoiced_by_id?: string | null
          invoiced_by_name?: string | null
          issue_description: string
          labour_cost?: number | null
          offered_to_receiver_at?: string | null
          offered_to_receiver_by_id?: string | null
          offered_to_receiver_by_name?: string | null
          order_id?: string | null
          part_name?: string | null
          part_number?: string | null
          part_spec?: string | null
          parts_arrived?: boolean
          parts_arrived_at?: string | null
          parts_arrived_by_id?: string | null
          parts_arrived_by_name?: string | null
          parts_cost?: number | null
          parts_in_stock?: boolean
          parts_in_stock_at?: string | null
          parts_in_stock_by_id?: string | null
          parts_in_stock_by_name?: string | null
          parts_ordered?: boolean
          parts_ordered_at?: string | null
          parts_ordered_by_id?: string | null
          parts_ordered_by_name?: string | null
          priced_at?: string | null
          priced_by_id?: string | null
          priced_by_name?: string | null
          receiver_approved_at?: string | null
          receiver_approved_source?: string | null
          receiver_confirmation_sent_at?: string | null
          receiver_declined_at?: string | null
          repair_id?: string | null
          requested_by_id: string
          requested_by_name: string
          resolved_at?: string | null
          resolved_by_id?: string | null
          resolved_by_name?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          billing_party?: string
          created_at?: string
          customer_responded_at?: string | null
          customer_response?: string | null
          decline_notified_at?: string | null
          estimated_cost?: number | null
          external_fault_id?: string | null
          external_synced_at?: string | null
          id?: string
          inspection_id?: string
          inventory_item_id?: string | null
          inventory_qty?: number | null
          inventory_state?: string | null
          invoice_id?: string | null
          invoice_number?: string | null
          invoice_public_url?: string | null
          invoice_url?: string | null
          invoiced_at?: string | null
          invoiced_by_id?: string | null
          invoiced_by_name?: string | null
          issue_description?: string
          labour_cost?: number | null
          offered_to_receiver_at?: string | null
          offered_to_receiver_by_id?: string | null
          offered_to_receiver_by_name?: string | null
          order_id?: string | null
          part_name?: string | null
          part_number?: string | null
          part_spec?: string | null
          parts_arrived?: boolean
          parts_arrived_at?: string | null
          parts_arrived_by_id?: string | null
          parts_arrived_by_name?: string | null
          parts_cost?: number | null
          parts_in_stock?: boolean
          parts_in_stock_at?: string | null
          parts_in_stock_by_id?: string | null
          parts_in_stock_by_name?: string | null
          parts_ordered?: boolean
          parts_ordered_at?: string | null
          parts_ordered_by_id?: string | null
          parts_ordered_by_name?: string | null
          priced_at?: string | null
          priced_by_id?: string | null
          priced_by_name?: string | null
          receiver_approved_at?: string | null
          receiver_approved_source?: string | null
          receiver_confirmation_sent_at?: string | null
          receiver_declined_at?: string | null
          repair_id?: string | null
          requested_by_id?: string
          requested_by_name?: string
          resolved_at?: string | null
          resolved_by_id?: string | null
          resolved_by_name?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inspection_issues_inspection_id_fkey"
            columns: ["inspection_id"]
            isOneToOne: false
            referencedRelation: "bicycle_inspections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspection_issues_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "parts_inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspection_issues_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspection_issues_repair_id_fkey"
            columns: ["repair_id"]
            isOneToOne: false
            referencedRelation: "labour_times"
            referencedColumns: ["repair_id"]
          },
          {
            foreignKeyName: "inspection_issues_requested_by_id_fkey"
            columns: ["requested_by_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspection_issues_resolved_by_id_fkey"
            columns: ["resolved_by_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inspection_stage_history: {
        Row: {
          changed_at: string
          changed_by_id: string | null
          changed_by_name: string | null
          from_status: string | null
          id: string
          inspection_id: string
          is_estimate: boolean
          to_status: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by_id?: string | null
          changed_by_name?: string | null
          from_status?: string | null
          id?: string
          inspection_id: string
          is_estimate?: boolean
          to_status: string
        }
        Update: {
          changed_at?: string
          changed_by_id?: string | null
          changed_by_name?: string | null
          from_status?: string | null
          id?: string
          inspection_id?: string
          is_estimate?: boolean
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "inspection_stage_history_inspection_id_fkey"
            columns: ["inspection_id"]
            isOneToOne: false
            referencedRelation: "bicycle_inspections"
            referencedColumns: ["id"]
          },
        ]
      }
      inspection_upsell_offers: {
        Row: {
          accepted_at: string | null
          backfilled: boolean
          booked_sent_at: string | null
          collected_sent_at: string | null
          created_at: string
          depot_sent_at: string | null
          invoice_error: string | null
          invoice_id: string | null
          invoice_number: string | null
          invoice_started_at: string | null
          order_id: string
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          backfilled?: boolean
          booked_sent_at?: string | null
          collected_sent_at?: string | null
          created_at?: string
          depot_sent_at?: string | null
          invoice_error?: string | null
          invoice_id?: string | null
          invoice_number?: string | null
          invoice_started_at?: string | null
          order_id: string
          token?: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          backfilled?: boolean
          booked_sent_at?: string | null
          collected_sent_at?: string | null
          created_at?: string
          depot_sent_at?: string | null
          invoice_error?: string | null
          invoice_id?: string | null
          invoice_number?: string | null
          invoice_started_at?: string | null
          order_id?: string
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inspection_upsell_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_call_logs: {
        Row: {
          created_at: string
          direction: string
          duration_ms: number | null
          error_label: string | null
          id: string
          operation: string
          provider: string
          status_code: number | null
          success: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          direction?: string
          duration_ms?: number | null
          error_label?: string | null
          id?: string
          operation: string
          provider: string
          status_code?: number | null
          success?: boolean
        }
        Update: {
          created_at?: string
          direction?: string
          duration_ms?: number | null
          error_label?: string | null
          id?: string
          operation?: string
          provider?: string
          status_code?: number | null
          success?: boolean
        }
        Relationships: []
      }
      invoice_history: {
        Row: {
          created_at: string
          customer_email: string
          customer_id: string
          customer_name: string
          end_date: string
          error_message: string | null
          id: string
          order_count: number
          quickbooks_invoice_id: string | null
          quickbooks_invoice_number: string | null
          quickbooks_invoice_public_url: string | null
          quickbooks_invoice_url: string | null
          start_date: string
          status: string
          total_amount: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_email: string
          customer_id: string
          customer_name: string
          end_date: string
          error_message?: string | null
          id?: string
          order_count: number
          quickbooks_invoice_id?: string | null
          quickbooks_invoice_number?: string | null
          quickbooks_invoice_public_url?: string | null
          quickbooks_invoice_url?: string | null
          start_date: string
          status?: string
          total_amount: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          customer_email?: string
          customer_id?: string
          customer_name?: string
          end_date?: string
          error_message?: string | null
          id?: string
          order_count?: number
          quickbooks_invoice_id?: string | null
          quickbooks_invoice_number?: string | null
          quickbooks_invoice_public_url?: string | null
          quickbooks_invoice_url?: string | null
          start_date?: string
          status?: string
          total_amount?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      invoice_reminder_contacts: {
        Row: {
          created_at: string
          customer_key: string
          customer_name: string
          phone: string
          qb_customer_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_key: string
          customer_name: string
          phone: string
          qb_customer_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          customer_key?: string
          customer_name?: string
          phone?: string
          qb_customer_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      kb_article_versions: {
        Row: {
          article_id: string
          body: string
          created_at: string
          edited_by: string | null
          id: string
          summary: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          body: string
          created_at?: string
          edited_by?: string | null
          id?: string
          summary?: string | null
          title: string
        }
        Update: {
          article_id?: string
          body?: string
          created_at?: string
          edited_by?: string | null
          id?: string
          summary?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "kb_article_versions_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "kb_articles"
            referencedColumns: ["id"]
          },
        ]
      }
      kb_articles: {
        Row: {
          body: string
          category_id: string | null
          created_at: string
          created_by: string | null
          id: string
          related_links: NonNullable<Json>
          slug: string
          sort_order: number
          status: string
          summary: string | null
          tags: string[]
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          related_links?: NonNullable<Json>
          slug: string
          sort_order?: number
          status?: string
          summary?: string | null
          tags?: string[]
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: string
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          related_links?: NonNullable<Json>
          slug?: string
          sort_order?: number
          status?: string
          summary?: string | null
          tags?: string[]
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kb_articles_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "kb_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      kb_categories: {
        Row: {
          created_at: string
          description: string | null
          icon: string | null
          id: string
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      kb_checklist_items: {
        Row: {
          article_id: string
          created_at: string
          guidance: string | null
          id: string
          position: number
          text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          created_at?: string
          guidance?: string | null
          id?: string
          position?: number
          text: string
          updated_at?: string
        }
        Update: {
          article_id?: string
          created_at?: string
          guidance?: string | null
          id?: string
          position?: number
          text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kb_checklist_items_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "kb_articles"
            referencedColumns: ["id"]
          },
        ]
      }
      kb_checklist_run_items: {
        Row: {
          completed_at: string | null
          completed_by: string | null
          created_at: string
          done: boolean
          id: string
          item_id: string | null
          note: string | null
          position: number
          run_id: string
          text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          done?: boolean
          id?: string
          item_id?: string | null
          note?: string | null
          position?: number
          run_id: string
          text: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          done?: boolean
          id?: string
          item_id?: string | null
          note?: string | null
          position?: number
          run_id?: string
          text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kb_checklist_run_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "kb_checklist_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kb_checklist_run_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "kb_checklist_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      kb_checklist_runs: {
        Row: {
          article_id: string
          completed_at: string | null
          created_at: string
          id: string
          label: string | null
          notes: string | null
          started_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          completed_at?: string | null
          created_at?: string
          id?: string
          label?: string | null
          notes?: string | null
          started_at?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          article_id?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          label?: string | null
          notes?: string | null
          started_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kb_checklist_runs_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "kb_articles"
            referencedColumns: ["id"]
          },
        ]
      }
      label_scans: {
        Row: {
          action: string
          created_at: string
          detail: string | null
          id: string
          lat: number | null
          lon: number | null
          order_id: string
          result: string
          role: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          detail?: string | null
          id?: string
          lat?: number | null
          lon?: number | null
          order_id: string
          result?: string
          role?: string | null
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          detail?: string | null
          id?: string
          lat?: number | null
          lon?: number | null
          order_id?: string
          result?: string
          role?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "label_scans_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      labour_time_multipliers: {
        Row: {
          adjustment_type: string
          applies_to: string | null
          modifier: string
          notes: string | null
          value: number
        }
        ComputedFields: never
        Insert: {
          adjustment_type: string
          applies_to?: string | null
          modifier: string
          notes?: string | null
          value: number
        }
        Update: {
          adjustment_type?: string
          applies_to?: string | null
          modifier?: string
          notes?: string | null
          value?: number
        }
        Relationships: []
      }
      labour_times: {
        Row: {
          bike_type: string
          brake_bed_in_required: string
          category: string
          combinable: string
          combined_saving_minutes: number
          common_parts: string | null
          difficulty_1_5: number
          labour_minutes: number
          min_charge_gbp: number
          notes: string | null
          repair_id: string
          repair_name: string
          safety_critical: string
          skill_level: string
          software_calibration_required: string
          specialist_tools: string | null
          subcategory: string
          suspension_setup_required: string
          test_ride_required: string
          torque_check_required: string
          warranty_eligible: string
        }
        ComputedFields: never
        Insert: {
          bike_type: string
          brake_bed_in_required: string
          category: string
          combinable: string
          combined_saving_minutes?: number
          common_parts?: string | null
          difficulty_1_5: number
          labour_minutes: number
          min_charge_gbp: number
          notes?: string | null
          repair_id: string
          repair_name: string
          safety_critical: string
          skill_level: string
          software_calibration_required: string
          specialist_tools?: string | null
          subcategory: string
          suspension_setup_required: string
          test_ride_required: string
          torque_check_required: string
          warranty_eligible: string
        }
        Update: {
          bike_type?: string
          brake_bed_in_required?: string
          category?: string
          combinable?: string
          combined_saving_minutes?: number
          common_parts?: string | null
          difficulty_1_5?: number
          labour_minutes?: number
          min_charge_gbp?: number
          notes?: string | null
          repair_id?: string
          repair_name?: string
          safety_critical?: string
          skill_level?: string
          software_calibration_required?: string
          specialist_tools?: string | null
          subcategory?: string
          suspension_setup_required?: string
          test_ride_required?: string
          torque_check_required?: string
          warranty_eligible?: string
        }
        Relationships: []
      }
      leg_events: {
        Row: {
          accessories: Json | null
          captured_at: string | null
          created_at: string
          customer_channels: string[]
          customer_notified_at: string | null
          distance_m: number | null
          driver_id: string | null
          driver_name: string | null
          eta_token: string | null
          event: string
          id: string
          leg_type: string
          note: string | null
          order_id: string
          proof_id: string | null
          reason: string | null
          route_date: string
          saved_route_assignment_id: string | null
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          accessories?: Json | null
          captured_at?: string | null
          created_at?: string
          customer_channels?: string[]
          customer_notified_at?: string | null
          distance_m?: number | null
          driver_id?: string | null
          driver_name?: string | null
          eta_token?: string | null
          event: string
          id?: string
          leg_type: string
          note?: string | null
          order_id: string
          proof_id?: string | null
          reason?: string | null
          route_date: string
          saved_route_assignment_id?: string | null
          vehicle_id?: string | null
        }
        Update: {
          accessories?: Json | null
          captured_at?: string | null
          created_at?: string
          customer_channels?: string[]
          customer_notified_at?: string | null
          distance_m?: number | null
          driver_id?: string | null
          driver_name?: string | null
          eta_token?: string | null
          event?: string
          id?: string
          leg_type?: string
          note?: string | null
          order_id?: string
          proof_id?: string | null
          reason?: string | null
          route_date?: string
          saved_route_assignment_id?: string | null
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leg_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leg_events_saved_route_assignment_id_fkey"
            columns: ["saved_route_assignment_id"]
            isOneToOne: false
            referencedRelation: "saved_route_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      lost_found_items: {
        Row: {
          collection_van_checked: boolean
          created_at: string
          created_by: string | null
          delivery_van_checked: boolean
          depot_checked: boolean
          description: string
          id: string
          item_name: string
          item_type: string
          order_id: string
          photo_path: string | null
          posted_tracking: string | null
          reporter_email: string | null
          reporter_name: string | null
          reporter_phone: string | null
          source: string
          stage: string
          stage_changed_at: string
          stage_changed_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          collection_van_checked?: boolean
          created_at?: string
          created_by?: string | null
          delivery_van_checked?: boolean
          depot_checked?: boolean
          description?: string
          id?: string
          item_name: string
          item_type?: string
          order_id: string
          photo_path?: string | null
          posted_tracking?: string | null
          reporter_email?: string | null
          reporter_name?: string | null
          reporter_phone?: string | null
          source?: string
          stage?: string
          stage_changed_at?: string
          stage_changed_by?: string | null
          updated_at?: string
        }
        Update: {
          collection_van_checked?: boolean
          created_at?: string
          created_by?: string | null
          delivery_van_checked?: boolean
          depot_checked?: boolean
          description?: string
          id?: string
          item_name?: string
          item_type?: string
          order_id?: string
          photo_path?: string | null
          posted_tracking?: string | null
          reporter_email?: string | null
          reporter_name?: string | null
          reporter_phone?: string | null
          source?: string
          stage?: string
          stage_changed_at?: string
          stage_changed_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lost_found_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_email_optouts: {
        Row: {
          created_at: string
          email_hash: string
          source: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_hash: string
          source?: string
        }
        Update: {
          created_at?: string
          email_hash?: string
          source?: string
        }
        Relationships: []
      }
      mechanic_timeslips: {
        Row: {
          admin_notes: string | null
          approved_at: string | null
          approved_by: string | null
          clock_in_at: string
          clock_in_lat: number | null
          clock_in_lng: number | null
          clock_in_photo_url: string | null
          clock_out_at: string | null
          clock_out_explanation: string | null
          clock_out_lat: number | null
          clock_out_lng: number | null
          clock_out_photo_url: string | null
          created_at: string
          date: string
          driver_id: string
          hourly_rate: number
          id: string
          location_missing: boolean
          lunch_hours: number
          quickbooks_bill_amount: number | null
          quickbooks_bill_claimed_at: string | null
          quickbooks_bill_created_at: string | null
          quickbooks_bill_error: string | null
          quickbooks_bill_id: string | null
          quickbooks_bill_number: string | null
          quickbooks_bill_url: string | null
          status: string
          total_hours: number | null
          total_pay: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          clock_in_at?: string
          clock_in_lat?: number | null
          clock_in_lng?: number | null
          clock_in_photo_url?: string | null
          clock_out_at?: string | null
          clock_out_explanation?: string | null
          clock_out_lat?: number | null
          clock_out_lng?: number | null
          clock_out_photo_url?: string | null
          created_at?: string
          date?: string
          driver_id: string
          hourly_rate?: number
          id?: string
          location_missing?: boolean
          lunch_hours?: number
          quickbooks_bill_amount?: number | null
          quickbooks_bill_claimed_at?: string | null
          quickbooks_bill_created_at?: string | null
          quickbooks_bill_error?: string | null
          quickbooks_bill_id?: string | null
          quickbooks_bill_number?: string | null
          quickbooks_bill_url?: string | null
          status?: string
          total_hours?: never
          total_pay?: never
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          clock_in_at?: string
          clock_in_lat?: number | null
          clock_in_lng?: number | null
          clock_in_photo_url?: string | null
          clock_out_at?: string | null
          clock_out_explanation?: string | null
          clock_out_lat?: number | null
          clock_out_lng?: number | null
          clock_out_photo_url?: string | null
          created_at?: string
          date?: string
          driver_id?: string
          hourly_rate?: number
          id?: string
          location_missing?: boolean
          lunch_hours?: number
          quickbooks_bill_amount?: number | null
          quickbooks_bill_claimed_at?: string | null
          quickbooks_bill_created_at?: string | null
          quickbooks_bill_error?: string | null
          quickbooks_bill_id?: string | null
          quickbooks_bill_number?: string | null
          quickbooks_bill_url?: string | null
          status?: string
          total_hours?: never
          total_pay?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mechanic_timeslips_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mechanic_timeslips_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notice_bars: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          is_active: boolean
          message: string
          restricted_to_roles: string[] | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          message: string
          restricted_to_roles?: string[] | null
          type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          message?: string
          restricted_to_roles?: string[] | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notice_bars_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      oauth_access_grants: {
        Row: {
          client_uuid: string
          created_at: string
          id: string
          last_used_at: string | null
          revoked_at: string | null
          scope: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_uuid: string
          created_at?: string
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          scope?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          client_uuid?: string
          created_at?: string
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          scope?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "oauth_access_grants_client_uuid_fkey"
            columns: ["client_uuid"]
            isOneToOne: false
            referencedRelation: "oauth_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      oauth_access_tokens: {
        Row: {
          created_at: string
          expires_at: string
          grant_id: string
          id: string
          revoked_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          grant_id: string
          id?: string
          revoked_at?: string | null
          token_hash: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          grant_id?: string
          id?: string
          revoked_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "oauth_access_tokens_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "oauth_access_grants"
            referencedColumns: ["id"]
          },
        ]
      }
      oauth_authorization_codes: {
        Row: {
          client_uuid: string
          code_challenge: string
          code_challenge_method: string
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          redirect_uri: string
          scope: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_uuid: string
          code_challenge: string
          code_challenge_method?: string
          code_hash: string
          created_at?: string
          expires_at: string
          id?: string
          redirect_uri: string
          scope?: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          client_uuid?: string
          code_challenge?: string
          code_challenge_method?: string
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          redirect_uri?: string
          scope?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "oauth_authorization_codes_client_uuid_fkey"
            columns: ["client_uuid"]
            isOneToOne: false
            referencedRelation: "oauth_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      oauth_clients: {
        Row: {
          client_id: string
          client_secret_hash: string
          contact_email: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          logo_url: string | null
          name: string
          redirect_uris: string[]
          secret_prefix: string
          updated_at: string
          webhook_events: string[]
          webhook_last_error: string | null
          webhook_last_status: string | null
          webhook_last_triggered_at: string | null
          webhook_secret_hash: string | null
          webhook_secret_prefix: string | null
          webhook_url: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          client_secret_hash: string
          contact_email?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name: string
          redirect_uris?: string[]
          secret_prefix: string
          updated_at?: string
          webhook_events?: string[]
          webhook_last_error?: string | null
          webhook_last_status?: string | null
          webhook_last_triggered_at?: string | null
          webhook_secret_hash?: string | null
          webhook_secret_prefix?: string | null
          webhook_url?: string | null
        }
        Update: {
          client_id?: string
          client_secret_hash?: string
          contact_email?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name?: string
          redirect_uris?: string[]
          secret_prefix?: string
          updated_at?: string
          webhook_events?: string[]
          webhook_last_error?: string | null
          webhook_last_status?: string | null
          webhook_last_triggered_at?: string | null
          webhook_secret_hash?: string | null
          webhook_secret_prefix?: string | null
          webhook_url?: string | null
        }
        Relationships: []
      }
      oauth_grant_addresses: {
        Row: {
          address_line_1: string
          address_line_2: string | null
          city: string
          contact_name: string | null
          contact_phone: string | null
          country: string
          county: string | null
          created_at: string
          grant_id: string
          id: string
          lat: number | null
          lon: number | null
          postcode: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address_line_1: string
          address_line_2?: string | null
          city: string
          contact_name?: string | null
          contact_phone?: string | null
          country?: string
          county?: string | null
          created_at?: string
          grant_id: string
          id?: string
          lat?: number | null
          lon?: number | null
          postcode: string
          updated_at?: string
          user_id: string
        }
        Update: {
          address_line_1?: string
          address_line_2?: string | null
          city?: string
          contact_name?: string | null
          contact_phone?: string | null
          country?: string
          county?: string | null
          created_at?: string
          grant_id?: string
          id?: string
          lat?: number | null
          lon?: number | null
          postcode?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "oauth_grant_addresses_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: true
            referencedRelation: "oauth_access_grants"
            referencedColumns: ["id"]
          },
        ]
      }
      oauth_refresh_tokens: {
        Row: {
          created_at: string
          expires_at: string
          grant_id: string
          id: string
          revoked_at: string | null
          rotated_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          grant_id: string
          id?: string
          revoked_at?: string | null
          rotated_at?: string | null
          token_hash: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          grant_id?: string
          id?: string
          revoked_at?: string | null
          rotated_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "oauth_refresh_tokens_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "oauth_access_grants"
            referencedColumns: ["id"]
          },
        ]
      }
      oauth_states: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          provider: string
          state: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          provider: string
          state: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          provider?: string
          state?: string
          user_id?: string
        }
        Relationships: []
      }
      order_comments: {
        Row: {
          admin_id: string
          admin_name: string
          comment: string
          created_at: string
          id: string
          order_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          admin_name: string
          comment: string
          created_at?: string
          id?: string
          order_id: string
          updated_at?: string
        }
        Update: {
          admin_id?: string
          admin_name?: string
          comment?: string
          created_at?: string
          id?: string
          order_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_comments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_invoice_exclusions: {
        Row: {
          created_at: string
          created_by: string | null
          order_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          order_id: string
          reason?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          order_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_invoice_exclusions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_invoice_links: {
        Row: {
          created_at: string
          id: string
          invoice_date: string | null
          link_source: string
          order_id: string
          quickbooks_invoice_id: string
          quickbooks_invoice_number: string | null
          quickbooks_invoice_url: string
          transport_net_amount: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invoice_date?: string | null
          link_source: string
          order_id: string
          quickbooks_invoice_id: string
          quickbooks_invoice_number?: string | null
          quickbooks_invoice_url: string
          transport_net_amount?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          invoice_date?: string | null
          link_source?: string
          order_id?: string
          quickbooks_invoice_id?: string
          quickbooks_invoice_number?: string | null
          quickbooks_invoice_url?: string
          transport_net_amount?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_invoice_links_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_invoice_sync_runs: {
        Row: {
          already_linked_count: number
          ambiguous_count: number
          completed_at: string | null
          error_message: string | null
          id: string
          invoices_scanned: number
          linked_count: number
          started_at: string
          started_by: string
          status: string
          unmatched_count: number
        }
        ComputedFields: never
        Insert: {
          already_linked_count?: number
          ambiguous_count?: number
          completed_at?: string | null
          error_message?: string | null
          id?: string
          invoices_scanned?: number
          linked_count?: number
          started_at?: string
          started_by: string
          status: string
          unmatched_count?: number
        }
        Update: {
          already_linked_count?: number
          ambiguous_count?: number
          completed_at?: string | null
          error_message?: string | null
          id?: string
          invoices_scanned?: number
          linked_count?: number
          started_at?: string
          started_by?: string
          status?: string
          unmatched_count?: number
        }
        Relationships: []
      }
      order_leg_availability: {
        Row: {
          availability_expired_at: string | null
          availability_status: Database["public"]["Enums"]["leg_availability_status"]
          created_at: string
          id: string
          leg_type: string
          order_id: string
          priority_boost: number
          redate_reminders: number
          redate_requested_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          availability_expired_at?: string | null
          availability_status?: Database["public"]["Enums"]["leg_availability_status"]
          created_at?: string
          id?: string
          leg_type: string
          order_id: string
          priority_boost?: number
          redate_reminders?: number
          redate_requested_at?: string | null
          updated_at?: string
        }
        Update: {
          availability_expired_at?: string | null
          availability_status?: Database["public"]["Enums"]["leg_availability_status"]
          created_at?: string
          id?: string
          leg_type?: string
          order_id?: string
          priority_boost?: number
          redate_reminders?: number
          redate_requested_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_leg_availability_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_update_log: {
        Row: {
          created_at: string
          id: string
          order_id: string
          recipient: string | null
          sent_at: string
          side: string
          stage_key: string
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          order_id: string
          recipient?: string | null
          sent_at?: string
          side: string
          stage_key: string
          subject?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          order_id?: string
          recipient?: string | null
          sent_at?: string
          side?: string
          stage_key?: string
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_update_log_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_update_run_log: {
        Row: {
          chunk_offset: number
          created_at: string
          due: number
          failed: number
          id: string
          run_date: string
          scanned: number
          sent: number
          skipped: number
          source: string | null
        }
        ComputedFields: never
        Insert: {
          chunk_offset?: number
          created_at?: string
          due?: number
          failed?: number
          id?: string
          run_date?: string
          scanned?: number
          sent?: number
          skipped?: number
          source?: string | null
        }
        Update: {
          chunk_offset?: number
          created_at?: string
          due?: number
          failed?: number
          id?: string
          run_date?: string
          scanned?: number
          sent?: number
          skipped?: number
          source?: string | null
        }
        Relationships: []
      }
      orders: {
        Row: {
          bike_brand: string | null
          bike_model: string | null
          bike_preparation_email_sent_at: string | null
          bike_quantity: number | null
          bike_type: string | null
          bike_value: number | null
          bikes: Json | null
          booked_by_id: string | null
          booked_by_name: string | null
          box_boxed_at: string | null
          box_boxed_by_id: string | null
          box_buyer: Json | null
          box_buyer_boxing_email_sent_at: string | null
          box_buyer_collected_email_sent_at: string | null
          box_collected_by_3p_at: string | null
          box_delivered_by_3p_at: string | null
          box_in_depot_at: string | null
          box_label_printed_at: string | null
          box_label_uploaded_at: string | null
          box_label_uploaded_by: string | null
          box_label_url: string | null
          box_my_bike_invoice_id: string | null
          box_my_bike_invoice_number: string | null
          box_my_bike_invoice_public_url: string | null
          box_my_bike_invoice_url: string | null
          box_my_bike_status: string | null
          box_tracking_url: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          collection_code: string | null
          collection_code_given_at: string | null
          collection_code_given_by: string | null
          collection_confirmation_sent_at: string | null
          collection_driver_name: string | null
          collection_driver_shipday_id: string | null
          created_at: string
          created_via_api: boolean
          current_site_id: string | null
          customer_order_number: string | null
          delivery_confirmation_sent_at: string | null
          delivery_date: Json | null
          delivery_driver_name: string | null
          delivery_driver_shipday_id: string | null
          delivery_instructions: string | null
          delivery_timeslot: string | null
          destination_region: string | null
          ferry_confirmation_sent_at: string | null
          ferry_partner_notified_at: string | null
          ferry_region: string | null
          foam_crossed_to_ni_at: string | null
          foam_delivered_ni_at: string | null
          foam_delivered_to_ferry_at: string | null
          foam_delivery_photos: NonNullable<Json>
          foam_foamed_at: string | null
          foam_foamed_by_id: string | null
          foam_label_uploaded_at: string | null
          foam_label_uploaded_by: string | null
          foam_label_url: string | null
          foam_pending_collection_at: string | null
          foam_pending_foaming_at: string | null
          foam_status: Database["public"]["Enums"]["foam_status"] | null
          foam_tracking_url: string | null
          guaranteed_collection_date: string | null
          guaranteed_delivery: boolean
          guaranteed_delivery_amount: number
          guaranteed_delivery_date: string | null
          guaranteed_delivery_invoice_id: string | null
          guaranteed_delivery_invoice_number: string | null
          guaranteed_delivery_invoice_public_url: string | null
          guaranteed_delivery_invoice_url: string | null
          guaranteed_delivery_invoiced_at: string | null
          guaranteed_delivery_marked_at: string | null
          guaranteed_delivery_marked_by_id: string | null
          guaranteed_delivery_marked_by_name: string | null
          guaranteed_delivery_note: string | null
          guaranteed_delivery_payer: string | null
          guaranteed_type: string
          held_by_driver_at: string | null
          held_by_driver_name: string | null
          id: string
          inspection_type: string | null
          iom_at_ferry_at: string | null
          iom_crossed_at: string | null
          iom_delivered_at: string | null
          iom_direction: string | null
          iom_foamed_at: string | null
          iom_inbound_collected_at: string | null
          iom_inbound_crossed_at: string | null
          iom_inbound_received_at: string | null
          iom_partner_ref: string | null
          iom_route: string | null
          is_bike_swap: boolean | null
          is_box_my_bike: boolean
          is_ebay_order: boolean | null
          is_isle_of_man: boolean
          is_northern_ireland: boolean
          is_scotland: boolean
          is_warehouse_storage: boolean
          loaded_from_locations: Json | null
          loaded_onto_van: boolean | null
          loaded_onto_van_at: string | null
          loaded_onto_van_by: string | null
          loaded_onto_van_by_name: string | null
          misallocated_at: string | null
          misallocated_by: string | null
          misallocated_by_name: string | null
          misallocated_from: string | null
          misallocated_original_at: string | null
          misallocated_original_by_name: string | null
          needs_inspection: boolean | null
          needs_payment_on_collection: boolean | null
          needs_payment_on_delivery: boolean
          ni_bfs_number: string | null
          ni_bfs_updated_at: string | null
          ni_direction: string | null
          ni_inbound_collected_at: string | null
          ni_inbound_ferry_crossed_at: string | null
          ni_inbound_received_at: string | null
          ni_inbound_status: string | null
          ni_partner_label_uploaded_at: string | null
          ni_partner_label_url: string | null
          ni_partner_token: string
          order_collected: boolean | null
          order_delivered: boolean | null
          payment_collection_phone: string | null
          payment_delivery_phone: string | null
          pickup_date: Json | null
          pickup_timeslot: string | null
          quickbooks_invoice_public_url: string | null
          receiver: NonNullable<Json>
          receiver_alt_location: Json | null
          receiver_confirmed_at: string | null
          receiver_contact_id: string | null
          receiver_notes: string | null
          returned_from_order_id: string | null
          returned_to_seller_at: string | null
          scheduled_at: string | null
          scheduled_delivery_date: string | null
          scheduled_pickup_date: string | null
          scotland_direction: string | null
          scotland_override: boolean | null
          sender: NonNullable<Json>
          sender_alt_location: Json | null
          sender_confirmed_at: string | null
          sender_contact_id: string | null
          sender_notes: string | null
          shipday_delivery_id: string | null
          shipday_pickup_id: string | null
          shopify_order_id: string | null
          status: Database["public"]["Enums"]["order_status"]
          storage_locations: Json | null
          swap_partner_order_id: string | null
          tracking_events: Json | null
          tracking_number: string | null
          updated_at: string
          use_large_bike_rate: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bike_brand?: string | null
          bike_model?: string | null
          bike_preparation_email_sent_at?: string | null
          bike_quantity?: number | null
          bike_type?: string | null
          bike_value?: number | null
          bikes?: Json | null
          booked_by_id?: string | null
          booked_by_name?: string | null
          box_boxed_at?: string | null
          box_boxed_by_id?: string | null
          box_buyer?: Json | null
          box_buyer_boxing_email_sent_at?: string | null
          box_buyer_collected_email_sent_at?: string | null
          box_collected_by_3p_at?: string | null
          box_delivered_by_3p_at?: string | null
          box_in_depot_at?: string | null
          box_label_printed_at?: string | null
          box_label_uploaded_at?: string | null
          box_label_uploaded_by?: string | null
          box_label_url?: string | null
          box_my_bike_invoice_id?: string | null
          box_my_bike_invoice_number?: string | null
          box_my_bike_invoice_public_url?: string | null
          box_my_bike_invoice_url?: string | null
          box_my_bike_status?: string | null
          box_tracking_url?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          collection_code?: string | null
          collection_code_given_at?: string | null
          collection_code_given_by?: string | null
          collection_confirmation_sent_at?: string | null
          collection_driver_name?: string | null
          collection_driver_shipday_id?: string | null
          created_at?: string
          created_via_api?: boolean
          current_site_id?: string | null
          customer_order_number?: string | null
          delivery_confirmation_sent_at?: string | null
          delivery_date?: Json | null
          delivery_driver_name?: string | null
          delivery_driver_shipday_id?: string | null
          delivery_instructions?: string | null
          delivery_timeslot?: string | null
          destination_region?: string | null
          ferry_confirmation_sent_at?: string | null
          ferry_partner_notified_at?: string | null
          ferry_region?: string | null
          foam_crossed_to_ni_at?: string | null
          foam_delivered_ni_at?: string | null
          foam_delivered_to_ferry_at?: string | null
          foam_delivery_photos?: NonNullable<Json>
          foam_foamed_at?: string | null
          foam_foamed_by_id?: string | null
          foam_label_uploaded_at?: string | null
          foam_label_uploaded_by?: string | null
          foam_label_url?: string | null
          foam_pending_collection_at?: string | null
          foam_pending_foaming_at?: string | null
          foam_status?: Database["public"]["Enums"]["foam_status"] | null
          foam_tracking_url?: string | null
          guaranteed_collection_date?: string | null
          guaranteed_delivery?: boolean
          guaranteed_delivery_amount?: number
          guaranteed_delivery_date?: string | null
          guaranteed_delivery_invoice_id?: string | null
          guaranteed_delivery_invoice_number?: string | null
          guaranteed_delivery_invoice_public_url?: string | null
          guaranteed_delivery_invoice_url?: string | null
          guaranteed_delivery_invoiced_at?: string | null
          guaranteed_delivery_marked_at?: string | null
          guaranteed_delivery_marked_by_id?: string | null
          guaranteed_delivery_marked_by_name?: string | null
          guaranteed_delivery_note?: string | null
          guaranteed_delivery_payer?: string | null
          guaranteed_type?: string
          held_by_driver_at?: string | null
          held_by_driver_name?: string | null
          id?: string
          inspection_type?: string | null
          iom_at_ferry_at?: string | null
          iom_crossed_at?: string | null
          iom_delivered_at?: string | null
          iom_direction?: string | null
          iom_foamed_at?: string | null
          iom_inbound_collected_at?: string | null
          iom_inbound_crossed_at?: string | null
          iom_inbound_received_at?: string | null
          iom_partner_ref?: string | null
          iom_route?: string | null
          is_bike_swap?: boolean | null
          is_box_my_bike?: boolean
          is_ebay_order?: boolean | null
          is_isle_of_man?: boolean
          is_northern_ireland?: boolean
          is_scotland?: boolean
          is_warehouse_storage?: boolean
          loaded_from_locations?: Json | null
          loaded_onto_van?: boolean | null
          loaded_onto_van_at?: string | null
          loaded_onto_van_by?: string | null
          loaded_onto_van_by_name?: string | null
          misallocated_at?: string | null
          misallocated_by?: string | null
          misallocated_by_name?: string | null
          misallocated_from?: string | null
          misallocated_original_at?: string | null
          misallocated_original_by_name?: string | null
          needs_inspection?: boolean | null
          needs_payment_on_collection?: boolean | null
          needs_payment_on_delivery?: boolean
          ni_bfs_number?: string | null
          ni_bfs_updated_at?: string | null
          ni_direction?: string | null
          ni_inbound_collected_at?: string | null
          ni_inbound_ferry_crossed_at?: string | null
          ni_inbound_received_at?: string | null
          ni_inbound_status?: string | null
          ni_partner_label_uploaded_at?: string | null
          ni_partner_label_url?: string | null
          ni_partner_token?: string
          order_collected?: boolean | null
          order_delivered?: boolean | null
          payment_collection_phone?: string | null
          payment_delivery_phone?: string | null
          pickup_date?: Json | null
          pickup_timeslot?: string | null
          quickbooks_invoice_public_url?: string | null
          receiver: NonNullable<Json>
          receiver_alt_location?: Json | null
          receiver_confirmed_at?: string | null
          receiver_contact_id?: string | null
          receiver_notes?: string | null
          returned_from_order_id?: string | null
          returned_to_seller_at?: string | null
          scheduled_at?: string | null
          scheduled_delivery_date?: string | null
          scheduled_pickup_date?: string | null
          scotland_direction?: string | null
          scotland_override?: boolean | null
          sender: NonNullable<Json>
          sender_alt_location?: Json | null
          sender_confirmed_at?: string | null
          sender_contact_id?: string | null
          sender_notes?: string | null
          shipday_delivery_id?: string | null
          shipday_pickup_id?: string | null
          shopify_order_id?: string | null
          status: Database["public"]["Enums"]["order_status"]
          storage_locations?: Json | null
          swap_partner_order_id?: string | null
          tracking_events?: Json | null
          tracking_number?: string | null
          updated_at?: string
          use_large_bike_rate?: boolean
          user_id: string
        }
        Update: {
          bike_brand?: string | null
          bike_model?: string | null
          bike_preparation_email_sent_at?: string | null
          bike_quantity?: number | null
          bike_type?: string | null
          bike_value?: number | null
          bikes?: Json | null
          booked_by_id?: string | null
          booked_by_name?: string | null
          box_boxed_at?: string | null
          box_boxed_by_id?: string | null
          box_buyer?: Json | null
          box_buyer_boxing_email_sent_at?: string | null
          box_buyer_collected_email_sent_at?: string | null
          box_collected_by_3p_at?: string | null
          box_delivered_by_3p_at?: string | null
          box_in_depot_at?: string | null
          box_label_printed_at?: string | null
          box_label_uploaded_at?: string | null
          box_label_uploaded_by?: string | null
          box_label_url?: string | null
          box_my_bike_invoice_id?: string | null
          box_my_bike_invoice_number?: string | null
          box_my_bike_invoice_public_url?: string | null
          box_my_bike_invoice_url?: string | null
          box_my_bike_status?: string | null
          box_tracking_url?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          collection_code?: string | null
          collection_code_given_at?: string | null
          collection_code_given_by?: string | null
          collection_confirmation_sent_at?: string | null
          collection_driver_name?: string | null
          collection_driver_shipday_id?: string | null
          created_at?: string
          created_via_api?: boolean
          current_site_id?: string | null
          customer_order_number?: string | null
          delivery_confirmation_sent_at?: string | null
          delivery_date?: Json | null
          delivery_driver_name?: string | null
          delivery_driver_shipday_id?: string | null
          delivery_instructions?: string | null
          delivery_timeslot?: string | null
          destination_region?: string | null
          ferry_confirmation_sent_at?: string | null
          ferry_partner_notified_at?: string | null
          ferry_region?: string | null
          foam_crossed_to_ni_at?: string | null
          foam_delivered_ni_at?: string | null
          foam_delivered_to_ferry_at?: string | null
          foam_delivery_photos?: NonNullable<Json>
          foam_foamed_at?: string | null
          foam_foamed_by_id?: string | null
          foam_label_uploaded_at?: string | null
          foam_label_uploaded_by?: string | null
          foam_label_url?: string | null
          foam_pending_collection_at?: string | null
          foam_pending_foaming_at?: string | null
          foam_status?: Database["public"]["Enums"]["foam_status"] | null
          foam_tracking_url?: string | null
          guaranteed_collection_date?: string | null
          guaranteed_delivery?: boolean
          guaranteed_delivery_amount?: number
          guaranteed_delivery_date?: string | null
          guaranteed_delivery_invoice_id?: string | null
          guaranteed_delivery_invoice_number?: string | null
          guaranteed_delivery_invoice_public_url?: string | null
          guaranteed_delivery_invoice_url?: string | null
          guaranteed_delivery_invoiced_at?: string | null
          guaranteed_delivery_marked_at?: string | null
          guaranteed_delivery_marked_by_id?: string | null
          guaranteed_delivery_marked_by_name?: string | null
          guaranteed_delivery_note?: string | null
          guaranteed_delivery_payer?: string | null
          guaranteed_type?: string
          held_by_driver_at?: string | null
          held_by_driver_name?: string | null
          id?: string
          inspection_type?: string | null
          iom_at_ferry_at?: string | null
          iom_crossed_at?: string | null
          iom_delivered_at?: string | null
          iom_direction?: string | null
          iom_foamed_at?: string | null
          iom_inbound_collected_at?: string | null
          iom_inbound_crossed_at?: string | null
          iom_inbound_received_at?: string | null
          iom_partner_ref?: string | null
          iom_route?: string | null
          is_bike_swap?: boolean | null
          is_box_my_bike?: boolean
          is_ebay_order?: boolean | null
          is_isle_of_man?: boolean
          is_northern_ireland?: boolean
          is_scotland?: boolean
          is_warehouse_storage?: boolean
          loaded_from_locations?: Json | null
          loaded_onto_van?: boolean | null
          loaded_onto_van_at?: string | null
          loaded_onto_van_by?: string | null
          loaded_onto_van_by_name?: string | null
          misallocated_at?: string | null
          misallocated_by?: string | null
          misallocated_by_name?: string | null
          misallocated_from?: string | null
          misallocated_original_at?: string | null
          misallocated_original_by_name?: string | null
          needs_inspection?: boolean | null
          needs_payment_on_collection?: boolean | null
          needs_payment_on_delivery?: boolean
          ni_bfs_number?: string | null
          ni_bfs_updated_at?: string | null
          ni_direction?: string | null
          ni_inbound_collected_at?: string | null
          ni_inbound_ferry_crossed_at?: string | null
          ni_inbound_received_at?: string | null
          ni_inbound_status?: string | null
          ni_partner_label_uploaded_at?: string | null
          ni_partner_label_url?: string | null
          ni_partner_token?: string
          order_collected?: boolean | null
          order_delivered?: boolean | null
          payment_collection_phone?: string | null
          payment_delivery_phone?: string | null
          pickup_date?: Json | null
          pickup_timeslot?: string | null
          quickbooks_invoice_public_url?: string | null
          receiver?: NonNullable<Json>
          receiver_alt_location?: Json | null
          receiver_confirmed_at?: string | null
          receiver_contact_id?: string | null
          receiver_notes?: string | null
          returned_from_order_id?: string | null
          returned_to_seller_at?: string | null
          scheduled_at?: string | null
          scheduled_delivery_date?: string | null
          scheduled_pickup_date?: string | null
          scotland_direction?: string | null
          scotland_override?: boolean | null
          sender?: NonNullable<Json>
          sender_alt_location?: Json | null
          sender_confirmed_at?: string | null
          sender_contact_id?: string | null
          sender_notes?: string | null
          shipday_delivery_id?: string | null
          shipday_pickup_id?: string | null
          shopify_order_id?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          storage_locations?: Json | null
          swap_partner_order_id?: string | null
          tracking_events?: Json | null
          tracking_number?: string | null
          updated_at?: string
          use_large_bike_rate?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_current_site_id_fkey"
            columns: ["current_site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_receiver_contact_id_fkey"
            columns: ["receiver_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_returned_from_order_id_fkey"
            columns: ["returned_from_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_sender_contact_id_fkey"
            columns: ["sender_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      parts_inventory_alert_settings: {
        Row: {
          emails: string[]
          kind: string
          updated_at: string
          updated_by: string | null
          whatsapp_numbers: string[]
        }
        ComputedFields: never
        Insert: {
          emails?: string[]
          kind: string
          updated_at?: string
          updated_by?: string | null
          whatsapp_numbers?: string[]
        }
        Update: {
          emails?: string[]
          kind?: string
          updated_at?: string
          updated_by?: string | null
          whatsapp_numbers?: string[]
        }
        Relationships: []
      }
      parts_inventory_invoices: {
        Row: {
          created_at: string
          file_path: string | null
          id: string
          invoice_date: string | null
          invoice_ref: string | null
          kind: string
          supplier: string | null
          total: number | null
          uploaded_by: string | null
          uploaded_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_path?: string | null
          id?: string
          invoice_date?: string | null
          invoice_ref?: string | null
          kind: string
          supplier?: string | null
          total?: number | null
          uploaded_by?: string | null
          uploaded_by_name?: string | null
        }
        Update: {
          created_at?: string
          file_path?: string | null
          id?: string
          invoice_date?: string | null
          invoice_ref?: string | null
          kind?: string
          supplier?: string | null
          total?: number | null
          uploaded_by?: string | null
          uploaded_by_name?: string | null
        }
        Relationships: []
      }
      parts_inventory_items: {
        Row: {
          archived_at: string | null
          barcode: string | null
          barcode_key: string | null
          brand: string | null
          capacity_litres: number | null
          category: string | null
          created_at: string
          created_by: string | null
          id: string
          is_bulk: boolean
          kind: string
          location: string | null
          low_stock_alerted_at: string | null
          low_stock_level: number | null
          name: string
          notes: string | null
          part_number: string | null
          quantity: number
          reserved_qty: number
          sell_price: number | null
          supplier: string | null
          unit_cost: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          barcode?: string | null
          barcode_key?: never
          brand?: string | null
          capacity_litres?: number | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_bulk?: boolean
          kind: string
          location?: string | null
          low_stock_alerted_at?: string | null
          low_stock_level?: number | null
          name: string
          notes?: string | null
          part_number?: string | null
          quantity?: number
          reserved_qty?: number
          sell_price?: number | null
          supplier?: string | null
          unit_cost?: number | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          barcode?: string | null
          barcode_key?: never
          brand?: string | null
          capacity_litres?: number | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_bulk?: boolean
          kind?: string
          location?: string | null
          low_stock_alerted_at?: string | null
          low_stock_level?: number | null
          name?: string
          notes?: string | null
          part_number?: string | null
          quantity?: number
          reserved_qty?: number
          sell_price?: number | null
          supplier?: string | null
          unit_cost?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      parts_inventory_movements: {
        Row: {
          created_at: string
          created_by: string | null
          created_by_name: string | null
          id: string
          inspection_issue_id: string | null
          invoice_id: string | null
          item_id: string
          kind: string
          maintenance_log_id: string | null
          movement: string
          qty_after: number
          qty_change: number
          reason: string | null
          repair_job_id: string | null
          reserved_change: number
          unit_cost: number | null
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          id?: string
          inspection_issue_id?: string | null
          invoice_id?: string | null
          item_id: string
          kind: string
          maintenance_log_id?: string | null
          movement: string
          qty_after: number
          qty_change?: number
          reason?: string | null
          repair_job_id?: string | null
          reserved_change?: number
          unit_cost?: number | null
          vehicle_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          id?: string
          inspection_issue_id?: string | null
          invoice_id?: string | null
          item_id?: string
          kind?: string
          maintenance_log_id?: string | null
          movement?: string
          qty_after?: number
          qty_change?: number
          reason?: string | null
          repair_job_id?: string | null
          reserved_change?: number
          unit_cost?: number | null
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "parts_inventory_movements_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "parts_inventory_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_inventory_movements_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "parts_inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_inventory_movements_maintenance_log_id_fkey"
            columns: ["maintenance_log_id"]
            isOneToOne: false
            referencedRelation: "vehicle_maintenance_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_inventory_movements_repair_job_id_fkey"
            columns: ["repair_job_id"]
            isOneToOne: false
            referencedRelation: "fleet_repair_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_inventory_movements_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      parts_supplier_import_rows: {
        Row: {
          barcode: string | null
          brand: string | null
          category: string | null
          image_url: string | null
          import_id: string
          name: string
          price_breaks: Json | null
          product_code: string
          srp: number | null
          stock: string | null
          trade_price: number
          vat_exempt: boolean
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          brand?: string | null
          category?: string | null
          image_url?: string | null
          import_id: string
          name: string
          price_breaks?: Json | null
          product_code: string
          srp?: number | null
          stock?: string | null
          trade_price: number
          vat_exempt?: boolean
        }
        Update: {
          barcode?: string | null
          brand?: string | null
          category?: string | null
          image_url?: string | null
          import_id?: string
          name?: string
          price_breaks?: Json | null
          product_code?: string
          srp?: number | null
          stock?: string | null
          trade_price?: number
          vat_exempt?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "parts_supplier_import_rows_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "parts_supplier_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      parts_supplier_imports: {
        Row: {
          changed_count: number | null
          column_map: Json | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          delisted_count: number | null
          expected_rows: number
          file_name: string | null
          finished_at: string | null
          id: string
          new_count: number | null
          price_only: boolean
          row_count: number | null
          source: string
          status: string
          supplier_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          changed_count?: number | null
          column_map?: Json | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          delisted_count?: number | null
          expected_rows: number
          file_name?: string | null
          finished_at?: string | null
          id?: string
          new_count?: number | null
          price_only?: boolean
          row_count?: number | null
          source?: string
          status?: string
          supplier_id: string
          updated_at?: string
        }
        Update: {
          changed_count?: number | null
          column_map?: Json | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          delisted_count?: number | null
          expected_rows?: number
          file_name?: string | null
          finished_at?: string | null
          id?: string
          new_count?: number | null
          price_only?: boolean
          row_count?: number | null
          source?: string
          status?: string
          supplier_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "parts_supplier_imports_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "parts_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      parts_supplier_part_details: {
        Row: {
          details: NonNullable<Json>
          product_code: string
          search: unknown
          supplier_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          details: NonNullable<Json>
          product_code: string
          search: unknown
          supplier_id: string
          updated_at?: string
        }
        Update: {
          details?: NonNullable<Json>
          product_code?: string
          search?: unknown
          supplier_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "parts_supplier_part_details_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "parts_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      parts_supplier_prices: {
        Row: {
          barcode: string | null
          barcode_key: string | null
          brand: string | null
          category: string | null
          code_key: string | null
          created_at: string
          delisted_at: string | null
          id: string
          image_url: string | null
          name: string
          price_breaks: Json | null
          product_code: string
          search_text: string | null
          srp: number | null
          stock: string | null
          supplier_id: string
          trade_price: number
          updated_at: string
          vat_exempt: boolean
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          barcode_key?: never
          brand?: string | null
          category?: string | null
          code_key?: never
          created_at?: string
          delisted_at?: string | null
          id?: string
          image_url?: string | null
          name: string
          price_breaks?: Json | null
          product_code: string
          search_text?: never
          srp?: number | null
          stock?: string | null
          supplier_id: string
          trade_price: number
          updated_at?: string
          vat_exempt?: boolean
        }
        Update: {
          barcode?: string | null
          barcode_key?: never
          brand?: string | null
          category?: string | null
          code_key?: never
          created_at?: string
          delisted_at?: string | null
          id?: string
          image_url?: string | null
          name?: string
          price_breaks?: Json | null
          product_code?: string
          search_text?: never
          srp?: number | null
          stock?: string | null
          supplier_id?: string
          trade_price?: number
          updated_at?: string
          vat_exempt?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "parts_supplier_prices_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "parts_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      parts_suppliers: {
        Row: {
          account_code: string | null
          archived_at: string | null
          column_map: Json | null
          created_at: string
          created_by: string | null
          id: string
          image_base_url: string | null
          kind: string
          last_import_at: string | null
          last_import_file: string | null
          last_import_rows: number | null
          name: string
          price_column_map: Json | null
          srp_includes_vat: boolean
          trade_includes_vat: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_code?: string | null
          archived_at?: string | null
          column_map?: Json | null
          created_at?: string
          created_by?: string | null
          id?: string
          image_base_url?: string | null
          kind?: string
          last_import_at?: string | null
          last_import_file?: string | null
          last_import_rows?: number | null
          name: string
          price_column_map?: Json | null
          srp_includes_vat?: boolean
          trade_includes_vat?: boolean
          updated_at?: string
        }
        Update: {
          account_code?: string | null
          archived_at?: string | null
          column_map?: Json | null
          created_at?: string
          created_by?: string | null
          id?: string
          image_base_url?: string | null
          kind?: string
          last_import_at?: string | null
          last_import_file?: string | null
          last_import_rows?: number | null
          name?: string
          price_column_map?: Json | null
          srp_includes_vat?: boolean
          trade_includes_vat?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      payment_confirmations: {
        Row: {
          confirmed_at: string
          created_at: string
          driver_id: string | null
          driver_name: string | null
          id: string
          leg_type: string
          method: string
          order_id: string
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          confirmed_at: string
          created_at?: string
          driver_id?: string | null
          driver_name?: string | null
          id?: string
          leg_type: string
          method?: string
          order_id: string
          phone?: string | null
        }
        Update: {
          confirmed_at?: string
          created_at?: string
          driver_id?: string | null
          driver_name?: string | null
          id?: string
          leg_type?: string
          method?: string
          order_id?: string
          phone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_confirmations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_runs: {
        Row: {
          auto_attempted_at: string | null
          created_at: string
          grand_total: number
          pay_date: string
          sent_by: string | null
          totals: NonNullable<Json>
          updated_at: string
          week_start: string
          whatsapp_sent_at: string | null
          whatsapp_status: string | null
        }
        ComputedFields: never
        Insert: {
          auto_attempted_at?: string | null
          created_at?: string
          grand_total?: number
          pay_date: string
          sent_by?: string | null
          totals?: NonNullable<Json>
          updated_at?: string
          week_start: string
          whatsapp_sent_at?: string | null
          whatsapp_status?: string | null
        }
        Update: {
          auto_attempted_at?: string | null
          created_at?: string
          grand_total?: number
          pay_date?: string
          sent_by?: string | null
          totals?: NonNullable<Json>
          updated_at?: string
          week_start?: string
          whatsapp_sent_at?: string | null
          whatsapp_status?: string | null
        }
        Relationships: []
      }
      payroll_settings: {
        Row: {
          driver_account_id: string | null
          driver_account_name: string | null
          id: number
          mechanic_account_id: string | null
          mechanic_account_name: string | null
          updated_at: string
          updated_by: string | null
          whatsapp_number: string
        }
        ComputedFields: never
        Insert: {
          driver_account_id?: string | null
          driver_account_name?: string | null
          id?: number
          mechanic_account_id?: string | null
          mechanic_account_name?: string | null
          updated_at?: string
          updated_by?: string | null
          whatsapp_number?: string
        }
        Update: {
          driver_account_id?: string | null
          driver_account_name?: string | null
          id?: number
          mechanic_account_id?: string | null
          mechanic_account_name?: string | null
          updated_at?: string
          updated_by?: string | null
          whatsapp_number?: string
        }
        Relationships: []
      }
      payroll_vendor_links: {
        Row: {
          created_at: string
          quickbooks_vendor_id: string
          user_id: string
          vendor_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          quickbooks_vendor_id: string
          user_id: string
          vendor_name?: string | null
        }
        Update: {
          created_at?: string
          quickbooks_vendor_id?: string
          user_id?: string
          vendor_name?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          account_status:
            | Database["public"]["Enums"]["account_status_type"]
            | null
          accounts_email: string | null
          address_line_1: string | null
          address_line_2: string | null
          annual_leave_days: number
          available_hours: number | null
          city: string | null
          company_name: string | null
          country: string | null
          county: string | null
          created_at: string
          default_vehicle_id: string | null
          depot_id: string | null
          email: string | null
          hourly_rate: number | null
          id: string
          is_active: boolean | null
          is_business: boolean | null
          is_test_account: boolean
          large_bike_rate_code: string | null
          large_bike_rate_from: string | null
          large_bike_rate_price: number | null
          latitude: number | null
          leave_year_start: string
          licence_back_path: string | null
          licence_check_code_path: string | null
          licence_expiry: string | null
          licence_front_path: string | null
          licence_number: string | null
          licence_updated_at: string | null
          longitude: number | null
          name: string | null
          opening_hours: Json | null
          pay_type: string
          per_mile_rate: number | null
          phone: string | null
          postal_code: string | null
          quickbooks_customer_id: string | null
          role: Database["public"]["Enums"]["user_role"]
          shipday_driver_id: string | null
          shipday_driver_name: string | null
          shipday_temp_driver_id: string | null
          shipday_temp_driver_name: string | null
          show_sender_on_label: boolean
          special_rate_code: string | null
          special_rate_price: number | null
          table_preferences: Json | null
          task_notifications_seen_at: string | null
          updated_at: string
          uses_inhouse_app: boolean
          uses_own_van: boolean | null
          van_allowance: number | null
          website: string | null
          workshop_hourly_rate: number | null
        }
        ComputedFields: never
        Insert: {
          account_status?:
            | Database["public"]["Enums"]["account_status_type"]
            | null
          accounts_email?: string | null
          address_line_1?: string | null
          address_line_2?: string | null
          annual_leave_days?: number
          available_hours?: number | null
          city?: string | null
          company_name?: string | null
          country?: string | null
          county?: string | null
          created_at?: string
          default_vehicle_id?: string | null
          depot_id?: string | null
          email?: string | null
          hourly_rate?: number | null
          id: string
          is_active?: boolean | null
          is_business?: boolean | null
          is_test_account?: boolean
          large_bike_rate_code?: string | null
          large_bike_rate_from?: string | null
          large_bike_rate_price?: number | null
          latitude?: number | null
          leave_year_start?: string
          licence_back_path?: string | null
          licence_check_code_path?: string | null
          licence_expiry?: string | null
          licence_front_path?: string | null
          licence_number?: string | null
          licence_updated_at?: string | null
          longitude?: number | null
          name?: string | null
          opening_hours?: Json | null
          pay_type?: string
          per_mile_rate?: number | null
          phone?: string | null
          postal_code?: string | null
          quickbooks_customer_id?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          shipday_driver_id?: string | null
          shipday_driver_name?: string | null
          shipday_temp_driver_id?: string | null
          shipday_temp_driver_name?: string | null
          show_sender_on_label?: boolean
          special_rate_code?: string | null
          special_rate_price?: number | null
          table_preferences?: Json | null
          task_notifications_seen_at?: string | null
          updated_at?: string
          uses_inhouse_app?: boolean
          uses_own_van?: boolean | null
          van_allowance?: number | null
          website?: string | null
          workshop_hourly_rate?: number | null
        }
        Update: {
          account_status?:
            | Database["public"]["Enums"]["account_status_type"]
            | null
          accounts_email?: string | null
          address_line_1?: string | null
          address_line_2?: string | null
          annual_leave_days?: number
          available_hours?: number | null
          city?: string | null
          company_name?: string | null
          country?: string | null
          county?: string | null
          created_at?: string
          default_vehicle_id?: string | null
          depot_id?: string | null
          email?: string | null
          hourly_rate?: number | null
          id?: string
          is_active?: boolean | null
          is_business?: boolean | null
          is_test_account?: boolean
          large_bike_rate_code?: string | null
          large_bike_rate_from?: string | null
          large_bike_rate_price?: number | null
          latitude?: number | null
          leave_year_start?: string
          licence_back_path?: string | null
          licence_check_code_path?: string | null
          licence_expiry?: string | null
          licence_front_path?: string | null
          licence_number?: string | null
          licence_updated_at?: string | null
          longitude?: number | null
          name?: string | null
          opening_hours?: Json | null
          pay_type?: string
          per_mile_rate?: number | null
          phone?: string | null
          postal_code?: string | null
          quickbooks_customer_id?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          shipday_driver_id?: string | null
          shipday_driver_name?: string | null
          shipday_temp_driver_id?: string | null
          shipday_temp_driver_name?: string | null
          show_sender_on_label?: boolean
          special_rate_code?: string | null
          special_rate_price?: number | null
          table_preferences?: Json | null
          task_notifications_seen_at?: string | null
          updated_at?: string
          uses_inhouse_app?: boolean
          uses_own_van?: boolean | null
          van_allowance?: number | null
          website?: string | null
          workshop_hourly_rate?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_default_vehicle_id_fkey"
            columns: ["default_vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      quickbooks_invoice_status: {
        Row: {
          balance: number
          checked_at: string
          created_at: string
          customer_name: string | null
          deleted: boolean
          doc_number: string | null
          due_date: string | null
          qb_customer_id: string | null
          quickbooks_invoice_id: string
          total_amount: number
          txn_date: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          checked_at?: string
          created_at?: string
          customer_name?: string | null
          deleted?: boolean
          doc_number?: string | null
          due_date?: string | null
          qb_customer_id?: string | null
          quickbooks_invoice_id: string
          total_amount?: number
          txn_date?: string | null
          updated_at?: string
        }
        Update: {
          balance?: number
          checked_at?: string
          created_at?: string
          customer_name?: string | null
          deleted?: boolean
          doc_number?: string | null
          due_date?: string | null
          qb_customer_id?: string | null
          quickbooks_invoice_id?: string
          total_amount?: number
          txn_date?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      quickbooks_tokens: {
        Row: {
          access_token: string
          company_id: string | null
          created_at: string
          expires_at: string
          id: string
          refresh_token: string | null
          scope: string | null
          token_type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          company_id?: string | null
          created_at?: string
          expires_at: string
          id?: string
          refresh_token?: string | null
          scope?: string | null
          token_type?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string
          company_id?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          refresh_token?: string | null
          scope?: string | null
          token_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      quickbooks_unmatched_invoices: {
        Row: {
          customer_name: string | null
          invoice_date: string | null
          invoice_number: string | null
          quickbooks_invoice_id: string
          synced_at: string
          total_amount: number | null
        }
        ComputedFields: never
        Insert: {
          customer_name?: string | null
          invoice_date?: string | null
          invoice_number?: string | null
          quickbooks_invoice_id: string
          synced_at?: string
          total_amount?: number | null
        }
        Update: {
          customer_name?: string | null
          invoice_date?: string | null
          invoice_number?: string | null
          quickbooks_invoice_id?: string
          synced_at?: string
          total_amount?: number | null
        }
        Relationships: []
      }
      review_actions: {
        Row: {
          completed_at: string | null
          created_at: string
          cycle_id: string
          description: string
          due_date: string | null
          id: string
          owner: Database["public"]["Enums"]["review_action_owner"]
          status: Database["public"]["Enums"]["review_action_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          cycle_id: string
          description: string
          due_date?: string | null
          id?: string
          owner?: Database["public"]["Enums"]["review_action_owner"]
          status?: Database["public"]["Enums"]["review_action_status"]
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          cycle_id?: string
          description?: string
          due_date?: string | null
          id?: string
          owner?: Database["public"]["Enums"]["review_action_owner"]
          status?: Database["public"]["Enums"]["review_action_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_actions_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "review_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      review_cycles: {
        Row: {
          behaviour_score: number | null
          created_at: string
          created_by: string | null
          employee_acknowledged_at: string | null
          employee_agreement:
            | Database["public"]["Enums"]["review_agreement"]
            | null
          employee_comments: string | null
          employee_id: string
          employee_requests_discussion: boolean
          id: string
          manager_submitted_at: string | null
          meeting_notes: string | null
          overall_score: number | null
          performance_score: number | null
          period_end: string
          period_start: string
          review_date: string | null
          review_type: Database["public"]["Enums"]["review_type"]
          reviewer_id: string | null
          self_overall_score: number | null
          self_submitted_at: string | null
          signed_off_at: string | null
          signed_off_by: string | null
          stage: Database["public"]["Enums"]["review_stage"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          behaviour_score?: number | null
          created_at?: string
          created_by?: string | null
          employee_acknowledged_at?: string | null
          employee_agreement?:
            | Database["public"]["Enums"]["review_agreement"]
            | null
          employee_comments?: string | null
          employee_id: string
          employee_requests_discussion?: boolean
          id?: string
          manager_submitted_at?: string | null
          meeting_notes?: string | null
          overall_score?: number | null
          performance_score?: number | null
          period_end: string
          period_start: string
          review_date?: string | null
          review_type?: Database["public"]["Enums"]["review_type"]
          reviewer_id?: string | null
          self_overall_score?: number | null
          self_submitted_at?: string | null
          signed_off_at?: string | null
          signed_off_by?: string | null
          stage?: Database["public"]["Enums"]["review_stage"]
          updated_at?: string
        }
        Update: {
          behaviour_score?: number | null
          created_at?: string
          created_by?: string | null
          employee_acknowledged_at?: string | null
          employee_agreement?:
            | Database["public"]["Enums"]["review_agreement"]
            | null
          employee_comments?: string | null
          employee_id?: string
          employee_requests_discussion?: boolean
          id?: string
          manager_submitted_at?: string | null
          meeting_notes?: string | null
          overall_score?: number | null
          performance_score?: number | null
          period_end?: string
          period_start?: string
          review_date?: string | null
          review_type?: Database["public"]["Enums"]["review_type"]
          reviewer_id?: string | null
          self_overall_score?: number | null
          self_submitted_at?: string | null
          signed_off_at?: string | null
          signed_off_by?: string | null
          stage?: Database["public"]["Enums"]["review_stage"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_cycles_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_cycles_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      review_ratings: {
        Row: {
          category: Database["public"]["Enums"]["review_category"]
          comment: string | null
          competency_key: string
          created_at: string
          cycle_id: string
          id: string
          score: number | null
          source: Database["public"]["Enums"]["review_source"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: Database["public"]["Enums"]["review_category"]
          comment?: string | null
          competency_key: string
          created_at?: string
          cycle_id: string
          id?: string
          score?: number | null
          source: Database["public"]["Enums"]["review_source"]
          updated_at?: string
        }
        Update: {
          category?: Database["public"]["Enums"]["review_category"]
          comment?: string | null
          competency_key?: string
          created_at?: string
          cycle_id?: string
          id?: string
          score?: number | null
          source?: Database["public"]["Enums"]["review_source"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_ratings_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "review_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      review_responses: {
        Row: {
          answer: string | null
          created_at: string
          cycle_id: string
          id: string
          question_key: string
          source: Database["public"]["Enums"]["review_source"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer?: string | null
          created_at?: string
          cycle_id: string
          id?: string
          question_key: string
          source: Database["public"]["Enums"]["review_source"]
          updated_at?: string
        }
        Update: {
          answer?: string | null
          created_at?: string
          cycle_id?: string
          id?: string
          question_key?: string
          source?: Database["public"]["Enums"]["review_source"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_responses_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "review_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      role_route_permissions: {
        Row: {
          allowed: boolean
          created_at: string
          id: string
          role: Database["public"]["Enums"]["user_role"]
          route_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed?: boolean
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["user_role"]
          route_key: string
          updated_at?: string
        }
        Update: {
          allowed?: boolean
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
          route_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      rota_settings: {
        Row: {
          id: number
          min_drivers_per_day: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          min_drivers_per_day?: number
          updated_at?: string
        }
        Update: {
          id?: number
          min_drivers_per_day?: number
          updated_at?: string
        }
        Relationships: []
      }
      route_plan_routes: {
        Row: {
          affects_later_legs: Json | null
          created_at: string
          day_status: string
          geometry: string | null
          id: string
          is_expedition: boolean
          is_provisional: boolean
          max_load: number | null
          pass: string
          plan_id: string
          route_date: string
          selected: boolean
          stop_count: number | null
          total_duration_s: number | null
          total_miles: number | null
          tradeoff_note: string | null
          van_capacity: number | null
          van_id: string | null
          van_name: string | null
          variant: string
        }
        ComputedFields: never
        Insert: {
          affects_later_legs?: Json | null
          created_at?: string
          day_status?: string
          geometry?: string | null
          id?: string
          is_expedition?: boolean
          is_provisional?: boolean
          max_load?: number | null
          pass?: string
          plan_id: string
          route_date: string
          selected?: boolean
          stop_count?: number | null
          total_duration_s?: number | null
          total_miles?: number | null
          tradeoff_note?: string | null
          van_capacity?: number | null
          van_id?: string | null
          van_name?: string | null
          variant?: string
        }
        Update: {
          affects_later_legs?: Json | null
          created_at?: string
          day_status?: string
          geometry?: string | null
          id?: string
          is_expedition?: boolean
          is_provisional?: boolean
          max_load?: number | null
          pass?: string
          plan_id?: string
          route_date?: string
          selected?: boolean
          stop_count?: number | null
          total_duration_s?: number | null
          total_miles?: number | null
          tradeoff_note?: string | null
          van_capacity?: number | null
          van_id?: string | null
          van_name?: string | null
          variant?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_plan_routes_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "route_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      route_plan_stops: {
        Row: {
          created_at: string
          eta: string | null
          id: string
          is_difficult_area: boolean
          lat: number | null
          leg_type: string
          lon: number | null
          order_id: string
          route_id: string
          seq: number
          service_s: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          eta?: string | null
          id?: string
          is_difficult_area?: boolean
          lat?: number | null
          leg_type: string
          lon?: number | null
          order_id: string
          route_id: string
          seq: number
          service_s?: number
        }
        Update: {
          created_at?: string
          eta?: string | null
          id?: string
          is_difficult_area?: boolean
          lat?: number | null
          leg_type?: string
          lon?: number | null
          order_id?: string
          route_id?: string
          seq?: number
          service_s?: number
        }
        Relationships: [
          {
            foreignKeyName: "route_plan_stops_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "route_plan_routes"
            referencedColumns: ["id"]
          },
        ]
      }
      route_plans: {
        Row: {
          assume_next_day_inspection: boolean
          created_at: string
          created_by: string | null
          debug: Json | null
          firm_days: number
          generated_at: string
          horizon_end: string
          horizon_start: string
          id: string
          inspection_lead_days: number | null
          is_stale: boolean
          mode: string
          selected_dates: string[]
          shift_start: string
          shortfall: NonNullable<Json>
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assume_next_day_inspection?: boolean
          created_at?: string
          created_by?: string | null
          debug?: Json | null
          firm_days?: number
          generated_at?: string
          horizon_end: string
          horizon_start: string
          id?: string
          inspection_lead_days?: number | null
          is_stale?: boolean
          mode?: string
          selected_dates?: string[]
          shift_start?: string
          shortfall?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Update: {
          assume_next_day_inspection?: boolean
          created_at?: string
          created_by?: string | null
          debug?: Json | null
          firm_days?: number
          generated_at?: string
          horizon_end?: string
          horizon_start?: string
          id?: string
          inspection_lead_days?: number | null
          is_stale?: boolean
          mode?: string
          selected_dates?: string[]
          shift_start?: string
          shortfall?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      saved_route_assignments: {
        Row: {
          assigned_by: string | null
          created_at: string
          driver_id: string | null
          id: string
          loader_check_requested_at: string | null
          registration: string | null
          route_date: string
          saved_route_id: string
          shift_started_at: string | null
          started_at: string | null
          updated_at: string
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          created_at?: string
          driver_id?: string | null
          id?: string
          loader_check_requested_at?: string | null
          registration?: string | null
          route_date: string
          saved_route_id: string
          shift_started_at?: string | null
          started_at?: string | null
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          driver_id?: string | null
          id?: string
          loader_check_requested_at?: string | null
          registration?: string | null
          route_date?: string
          saved_route_id?: string
          shift_started_at?: string | null
          started_at?: string | null
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "saved_route_assignments_saved_route_id_fkey"
            columns: ["saved_route_id"]
            isOneToOne: false
            referencedRelation: "saved_routes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_route_assignments_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_routes: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          job_data: NonNullable<Json>
          name: string
          route_date: string | null
          start_time: string | null
          starting_bikes: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          job_data?: NonNullable<Json>
          name: string
          route_date?: string | null
          start_time?: string | null
          starting_bikes?: number | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          job_data?: NonNullable<Json>
          name?: string
          route_date?: string | null
          start_time?: string | null
          starting_bikes?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      scheduled_announcements: {
        Row: {
          created_at: string
          created_by: string
          error_message: string | null
          html_body: string
          id: string
          recipient_ids: string[] | null
          recipient_mode: string
          recipient_roles: string[] | null
          scheduled_at: string
          sent_at: string | null
          status: string
          subject: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          error_message?: string | null
          html_body: string
          id?: string
          recipient_ids?: string[] | null
          recipient_mode?: string
          recipient_roles?: string[] | null
          scheduled_at: string
          sent_at?: string | null
          status?: string
          subject: string
        }
        Update: {
          created_at?: string
          created_by?: string
          error_message?: string | null
          html_body?: string
          id?: string
          recipient_ids?: string[] | null
          recipient_mode?: string
          recipient_roles?: string[] | null
          scheduled_at?: string
          sent_at?: string | null
          status?: string
          subject?: string
        }
        Relationships: []
      }
      sites: {
        Row: {
          address: string | null
          code: string
          created_at: string
          display_order: number
          id: string
          is_active: boolean
          is_default: boolean
          lat: number | null
          lon: number | null
          name: string
          postcode: string | null
          updated_at: string
          yard_radius_m: number
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          code: string
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          is_default?: boolean
          lat?: number | null
          lon?: number | null
          name: string
          postcode?: string | null
          updated_at?: string
          yard_radius_m?: number
        }
        Update: {
          address?: string | null
          code?: string
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          is_default?: boolean
          lat?: number | null
          lon?: number | null
          name?: string
          postcode?: string | null
          updated_at?: string
          yard_radius_m?: number
        }
        Relationships: []
      }
      sms_messages: {
        Row: {
          created_at: string
          error: string | null
          id: string
          order_id: string | null
          provider_id: string | null
          recipient_masked: string | null
          side: string | null
          status: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          id?: string
          order_id?: string | null
          provider_id?: string | null
          recipient_masked?: string | null
          side?: string | null
          status?: string
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          order_id?: string | null
          provider_id?: string | null
          recipient_masked?: string | null
          side?: string | null
          status?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      spatial_ref_sys: {
        Row: {
          auth_name: string | null
          auth_srid: number | null
          proj4text: string | null
          srid: number
          srtext: string | null
        }
        ComputedFields: never
        Insert: {
          auth_name?: string | null
          auth_srid?: number | null
          proj4text?: string | null
          srid: number
          srtext?: string | null
        }
        Update: {
          auth_name?: string | null
          auth_srid?: number | null
          proj4text?: string | null
          srid?: number
          srtext?: string | null
        }
        Relationships: []
      }
      storage_bays: {
        Row: {
          created_at: string
          display_order: number
          id: string
          is_active: boolean
          label: string
          position_count: number
          site_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          label: string
          position_count: number
          site_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          label?: string
          position_count?: number
          site_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "storage_bays_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comments: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          id: string
          task_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          body: string
          created_at?: string
          id?: string
          task_id: string
          updated_at?: string
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          id?: string
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_comments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_recurrences: {
        Row: {
          active: boolean
          assignee_id: string | null
          assignee_role: Database["public"]["Enums"]["user_role"] | null
          category: string | null
          created_at: string
          created_by: string | null
          days_of_week: number[]
          description: string | null
          end_date: string | null
          estimated_minutes: number | null
          frequency: string
          horizon_days: number
          id: string
          interval_n: number
          last_generated_on: string | null
          priority: Database["public"]["Enums"]["task_priority"]
          start_date: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          assignee_id?: string | null
          assignee_role?: Database["public"]["Enums"]["user_role"] | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          days_of_week?: number[]
          description?: string | null
          end_date?: string | null
          estimated_minutes?: number | null
          frequency?: string
          horizon_days?: number
          id?: string
          interval_n?: number
          last_generated_on?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          start_date?: string
          title: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          assignee_id?: string | null
          assignee_role?: Database["public"]["Enums"]["user_role"] | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          days_of_week?: number[]
          description?: string | null
          end_date?: string | null
          estimated_minutes?: number | null
          frequency?: string
          horizon_days?: number
          id?: string
          interval_n?: number
          last_generated_on?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          start_date?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_recurrences_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assignee_id: string | null
          category: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          estimated_minutes: number | null
          id: string
          linked_conversation_id: string | null
          linked_inspection_id: string | null
          linked_order_id: string | null
          planned_date: string | null
          priority: Database["public"]["Enums"]["task_priority"]
          recurrence_id: string | null
          start_time: string | null
          status: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          category?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          estimated_minutes?: number | null
          id?: string
          linked_conversation_id?: string | null
          linked_inspection_id?: string | null
          linked_order_id?: string | null
          planned_date?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          recurrence_id?: string | null
          start_time?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          category?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          estimated_minutes?: number | null
          id?: string
          linked_conversation_id?: string | null
          linked_inspection_id?: string | null
          linked_order_id?: string | null
          planned_date?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          recurrence_id?: string | null
          start_time?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_linked_conversation_id_fkey"
            columns: ["linked_conversation_id"]
            isOneToOne: false
            referencedRelation: "cs_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_linked_inspection_id_fkey"
            columns: ["linked_inspection_id"]
            isOneToOne: false
            referencedRelation: "bicycle_inspections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_linked_order_id_fkey"
            columns: ["linked_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      timeslip_generation_logs: {
        Row: {
          drivers_processed: number | null
          error_message: string | null
          execution_duration_ms: number | null
          execution_time: string | null
          id: string
          run_date: string
          status: string
          timeslips_created: number | null
          warnings: string[] | null
        }
        ComputedFields: never
        Insert: {
          drivers_processed?: number | null
          error_message?: string | null
          execution_duration_ms?: number | null
          execution_time?: string | null
          id?: string
          run_date: string
          status: string
          timeslips_created?: number | null
          warnings?: string[] | null
        }
        Update: {
          drivers_processed?: number | null
          error_message?: string | null
          execution_duration_ms?: number | null
          execution_time?: string | null
          id?: string
          run_date?: string
          status?: string
          timeslips_created?: number | null
          warnings?: string[] | null
        }
        Relationships: []
      }
      timeslips: {
        Row: {
          admin_notes: string | null
          approved_at: string | null
          approved_by: string | null
          created_at: string | null
          custom_addon_hours: number
          custom_addons: Json | null
          date: string
          driver_id: string
          driving_hours: number
          hourly_rate: number
          id: string
          is_training: boolean
          job_locations: Json | null
          lunch_hours: number
          mileage: number | null
          pay_type: string
          per_mile_rate: number | null
          planned_snapshot: Json | null
          quickbooks_bill_amount: number | null
          quickbooks_bill_claimed_at: string | null
          quickbooks_bill_created_at: string | null
          quickbooks_bill_error: string | null
          quickbooks_bill_id: string | null
          quickbooks_bill_number: string | null
          quickbooks_bill_url: string | null
          route_links: string[] | null
          saved_route_id: string | null
          status: string
          stop_hours: number
          total_hours: number | null
          total_jobs: number | null
          total_pay: number | null
          total_stops: number
          trained_driver_id: string | null
          training_source_timeslip_id: string | null
          updated_at: string | null
          van_allowance: number | null
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string | null
          custom_addon_hours?: number
          custom_addons?: Json | null
          date: string
          driver_id: string
          driving_hours?: number
          hourly_rate: number
          id?: string
          is_training?: boolean
          job_locations?: Json | null
          lunch_hours?: number
          mileage?: number | null
          pay_type?: string
          per_mile_rate?: number | null
          planned_snapshot?: Json | null
          quickbooks_bill_amount?: number | null
          quickbooks_bill_claimed_at?: string | null
          quickbooks_bill_created_at?: string | null
          quickbooks_bill_error?: string | null
          quickbooks_bill_id?: string | null
          quickbooks_bill_number?: string | null
          quickbooks_bill_url?: string | null
          route_links?: string[] | null
          saved_route_id?: string | null
          status: string
          stop_hours?: number
          total_hours?: never
          total_jobs?: number | null
          total_pay?: never
          total_stops?: number
          trained_driver_id?: string | null
          training_source_timeslip_id?: string | null
          updated_at?: string | null
          van_allowance?: number | null
          vehicle_id?: string | null
        }
        Update: {
          admin_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string | null
          custom_addon_hours?: number
          custom_addons?: Json | null
          date?: string
          driver_id?: string
          driving_hours?: number
          hourly_rate?: number
          id?: string
          is_training?: boolean
          job_locations?: Json | null
          lunch_hours?: number
          mileage?: number | null
          pay_type?: string
          per_mile_rate?: number | null
          planned_snapshot?: Json | null
          quickbooks_bill_amount?: number | null
          quickbooks_bill_claimed_at?: string | null
          quickbooks_bill_created_at?: string | null
          quickbooks_bill_error?: string | null
          quickbooks_bill_id?: string | null
          quickbooks_bill_number?: string | null
          quickbooks_bill_url?: string | null
          route_links?: string[] | null
          saved_route_id?: string | null
          status?: string
          stop_hours?: number
          total_hours?: never
          total_jobs?: number | null
          total_pay?: never
          total_stops?: number
          trained_driver_id?: string | null
          training_source_timeslip_id?: string | null
          updated_at?: string | null
          van_allowance?: number | null
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "timeslips_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeslips_saved_route_id_fkey"
            columns: ["saved_route_id"]
            isOneToOne: false
            referencedRelation: "saved_routes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeslips_trained_driver_id_fkey"
            columns: ["trained_driver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeslips_training_source_timeslip_id_fkey"
            columns: ["training_source_timeslip_id"]
            isOneToOne: false
            referencedRelation: "timeslips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeslips_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      tracking_postcode_attempts: {
        Row: {
          attempted_at: string
          id: string
          ip: string | null
          order_id: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          id?: string
          ip?: string | null
          order_id: string
        }
        Update: {
          attempted_at?: string
          id?: string
          ip?: string | null
          order_id?: string
        }
        Relationships: []
      }
      trunk_run_items: {
        Row: {
          created_at: string
          destination_bay: string | null
          destination_position: number | null
          id: string
          notes: string | null
          order_id: string | null
          origin_bay: string | null
          origin_position: number | null
          run_id: string
          spaces: number
          status: string
          stock_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          destination_bay?: string | null
          destination_position?: number | null
          id?: string
          notes?: string | null
          order_id?: string | null
          origin_bay?: string | null
          origin_position?: number | null
          run_id: string
          spaces?: number
          status?: string
          stock_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          destination_bay?: string | null
          destination_position?: number | null
          id?: string
          notes?: string | null
          order_id?: string | null
          origin_bay?: string | null
          origin_position?: number | null
          run_id?: string
          spaces?: number
          status?: string
          stock_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trunk_run_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trunk_run_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "trunk_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trunk_run_items_stock_id_fkey"
            columns: ["stock_id"]
            isOneToOne: false
            referencedRelation: "warehouse_stock"
            referencedColumns: ["id"]
          },
        ]
      }
      trunk_runs: {
        Row: {
          arrived_at: string | null
          capacity_spaces: number
          created_at: string
          created_by: string | null
          departed_at: string | null
          destination_site_id: string | null
          direction: string
          driver_id: string | null
          driver_mode: string
          id: string
          notes: string | null
          origin_site_id: string | null
          run_date: string
          status: string
          updated_at: string
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          arrived_at?: string | null
          capacity_spaces?: number
          created_at?: string
          created_by?: string | null
          departed_at?: string | null
          destination_site_id?: string | null
          direction?: string
          driver_id?: string | null
          driver_mode?: string
          id?: string
          notes?: string | null
          origin_site_id?: string | null
          run_date: string
          status?: string
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          arrived_at?: string | null
          capacity_spaces?: number
          created_at?: string
          created_by?: string | null
          departed_at?: string | null
          destination_site_id?: string | null
          direction?: string
          driver_id?: string | null
          driver_mode?: string
          id?: string
          notes?: string | null
          origin_site_id?: string | null
          run_date?: string
          status?: string
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trunk_runs_destination_site_id_fkey"
            columns: ["destination_site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trunk_runs_origin_site_id_fkey"
            columns: ["origin_site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["user_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["user_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
          user_id?: string
        }
        Relationships: []
      }
      van_load_items: {
        Row: {
          bay_label: string | null
          bike_index: number
          bike_type: string | null
          created_at: string
          driver_checked_at: string | null
          driver_checked_by: string | null
          driver_checked_via: string | null
          from_holder_id: string | null
          from_holder_name: string | null
          id: string
          is_ebike: boolean
          loader_checked_at: string | null
          loader_checked_by: string | null
          loader_checked_via: string | null
          missing_notified_at: string | null
          missing_reported_at: string | null
          missing_reported_by: string | null
          order_id: string
          planned_at: string | null
          route_date: string
          saved_route_assignment_id: string
          slot_codes: string[]
          source: string
          spaces: number
          stop_number: number | null
          unallocated: boolean
          unloaded_at: string | null
          updated_at: string
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          bay_label?: string | null
          bike_index?: number
          bike_type?: string | null
          created_at?: string
          driver_checked_at?: string | null
          driver_checked_by?: string | null
          driver_checked_via?: string | null
          from_holder_id?: string | null
          from_holder_name?: string | null
          id?: string
          is_ebike?: boolean
          loader_checked_at?: string | null
          loader_checked_by?: string | null
          loader_checked_via?: string | null
          missing_notified_at?: string | null
          missing_reported_at?: string | null
          missing_reported_by?: string | null
          order_id: string
          planned_at?: string | null
          route_date: string
          saved_route_assignment_id: string
          slot_codes?: string[]
          source?: string
          spaces?: number
          stop_number?: number | null
          unallocated?: boolean
          unloaded_at?: string | null
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          bay_label?: string | null
          bike_index?: number
          bike_type?: string | null
          created_at?: string
          driver_checked_at?: string | null
          driver_checked_by?: string | null
          driver_checked_via?: string | null
          from_holder_id?: string | null
          from_holder_name?: string | null
          id?: string
          is_ebike?: boolean
          loader_checked_at?: string | null
          loader_checked_by?: string | null
          loader_checked_via?: string | null
          missing_notified_at?: string | null
          missing_reported_at?: string | null
          missing_reported_by?: string | null
          order_id?: string
          planned_at?: string | null
          route_date?: string
          saved_route_assignment_id?: string
          slot_codes?: string[]
          source?: string
          spaces?: number
          stop_number?: number | null
          unallocated?: boolean
          unloaded_at?: string | null
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "van_load_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "van_load_items_saved_route_assignment_id_fkey"
            columns: ["saved_route_assignment_id"]
            isOneToOne: false
            referencedRelation: "saved_route_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "van_load_items_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      van_load_signoffs: {
        Row: {
          bike_count: number
          id: string
          loader_id: string
          loader_name: string | null
          route_date: string
          saved_route_assignment_id: string
          signed_at: string
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          bike_count: number
          id?: string
          loader_id: string
          loader_name?: string | null
          route_date: string
          saved_route_assignment_id: string
          signed_at?: string
          vehicle_id?: string | null
        }
        Update: {
          bike_count?: number
          id?: string
          loader_id?: string
          loader_name?: string | null
          route_date?: string
          saved_route_assignment_id?: string
          signed_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "van_load_signoffs_saved_route_assignment_id_fkey"
            columns: ["saved_route_assignment_id"]
            isOneToOne: true
            referencedRelation: "saved_route_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "van_load_signoffs_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      van_unavailability: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          reason: string | null
          unavailable_on: string
          van_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          unavailable_on: string
          van_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          unavailable_on?: string
          van_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "van_unavailability_van_id_fkey"
            columns: ["van_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_insurance_policies: {
        Row: {
          created_at: string
          created_by: string | null
          end_date: string
          id: string
          insurer: string
          notes: string | null
          policy_number: string | null
          premium: number | null
          start_date: string
          updated_at: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          end_date: string
          id?: string
          insurer: string
          notes?: string | null
          policy_number?: string | null
          premium?: number | null
          start_date: string
          updated_at?: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          end_date?: string
          id?: string
          insurer?: string
          notes?: string | null
          policy_number?: string | null
          premium?: number | null
          start_date?: string
          updated_at?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_insurance_policies_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_issues: {
        Row: {
          assigned_to: string | null
          attachments: NonNullable<Json>
          breakdown_at: string | null
          breakdown_driver: string | null
          breakdown_location: string | null
          breakdown_route: string | null
          category: string | null
          created_at: string
          description: string | null
          id: string
          inspection_id: string | null
          is_breakdown: boolean
          recovery_cost: number | null
          recovery_provider: string | null
          rectification_evidence: string | null
          reported_by: string | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          severity: string
          status: string
          title: string
          updated_at: string
          vehicle_id: string
          verified_at: string | null
          verified_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          attachments?: NonNullable<Json>
          breakdown_at?: string | null
          breakdown_driver?: string | null
          breakdown_location?: string | null
          breakdown_route?: string | null
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          inspection_id?: string | null
          is_breakdown?: boolean
          recovery_cost?: number | null
          recovery_provider?: string | null
          rectification_evidence?: string | null
          reported_by?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          status?: string
          title: string
          updated_at?: string
          vehicle_id: string
          verified_at?: string | null
          verified_by_name?: string | null
        }
        Update: {
          assigned_to?: string | null
          attachments?: NonNullable<Json>
          breakdown_at?: string | null
          breakdown_driver?: string | null
          breakdown_location?: string | null
          breakdown_route?: string | null
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          inspection_id?: string | null
          is_breakdown?: boolean
          recovery_cost?: number | null
          recovery_provider?: string | null
          rectification_evidence?: string | null
          reported_by?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          status?: string
          title?: string
          updated_at?: string
          vehicle_id?: string
          verified_at?: string | null
          verified_by_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_issues_inspection_fk"
            columns: ["inspection_id"]
            isOneToOne: false
            referencedRelation: "fleet_inspections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_issues_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_maintenance_intervals: {
        Row: {
          created_at: string
          custom_name: string | null
          id: string
          interval_miles: number | null
          interval_months: number | null
          position:
            | Database["public"]["Enums"]["vehicle_service_position"]
            | null
          service_type: Database["public"]["Enums"]["vehicle_service_type"]
          updated_at: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          custom_name?: string | null
          id?: string
          interval_miles?: number | null
          interval_months?: number | null
          position?:
            | Database["public"]["Enums"]["vehicle_service_position"]
            | null
          service_type: Database["public"]["Enums"]["vehicle_service_type"]
          updated_at?: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          custom_name?: string | null
          id?: string
          interval_miles?: number | null
          interval_months?: number | null
          position?:
            | Database["public"]["Enums"]["vehicle_service_position"]
            | null
          service_type?: Database["public"]["Enums"]["vehicle_service_type"]
          updated_at?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_maintenance_intervals_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_maintenance_logs: {
        Row: {
          brand: string | null
          cost: number | null
          created_at: string
          created_by: string | null
          custom_name: string | null
          id: string
          model: string | null
          notes: string | null
          odometer_mi: number | null
          part_number: string | null
          position:
            | Database["public"]["Enums"]["vehicle_service_position"]
            | null
          repair_job_id: string | null
          service_date: string
          service_type: Database["public"]["Enums"]["vehicle_service_type"]
          updated_at: string
          vehicle_id: string
          vendor: string | null
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          cost?: number | null
          created_at?: string
          created_by?: string | null
          custom_name?: string | null
          id?: string
          model?: string | null
          notes?: string | null
          odometer_mi?: number | null
          part_number?: string | null
          position?:
            | Database["public"]["Enums"]["vehicle_service_position"]
            | null
          repair_job_id?: string | null
          service_date: string
          service_type: Database["public"]["Enums"]["vehicle_service_type"]
          updated_at?: string
          vehicle_id: string
          vendor?: string | null
        }
        Update: {
          brand?: string | null
          cost?: number | null
          created_at?: string
          created_by?: string | null
          custom_name?: string | null
          id?: string
          model?: string | null
          notes?: string | null
          odometer_mi?: number | null
          part_number?: string | null
          position?:
            | Database["public"]["Enums"]["vehicle_service_position"]
            | null
          repair_job_id?: string | null
          service_date?: string
          service_type?: Database["public"]["Enums"]["vehicle_service_type"]
          updated_at?: string
          vehicle_id?: string
          vendor?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_maintenance_logs_repair_job_id_fkey"
            columns: ["repair_job_id"]
            isOneToOne: false
            referencedRelation: "fleet_repair_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_maintenance_logs_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_odometer_readings: {
        Row: {
          created_at: string
          exception_reason: string | null
          id: string
          is_exception: boolean
          note: string | null
          odometer_mi: number
          reading_date: string
          recorded_by: string | null
          source: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exception_reason?: string | null
          id?: string
          is_exception?: boolean
          note?: string | null
          odometer_mi: number
          reading_date?: string
          recorded_by?: string | null
          source?: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          exception_reason?: string | null
          id?: string
          is_exception?: boolean
          note?: string | null
          odometer_mi?: number
          reading_date?: string
          recorded_by?: string | null
          source?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_odometer_readings_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicles: {
        Row: {
          assigned_driver_id: string | null
          bike_spaces: number | null
          clean_air_zones: boolean
          co2_emissions: number | null
          colour: string | null
          created_at: string
          created_by: string | null
          dartford_crossing: boolean
          date_of_last_v5c_issued: string | null
          engine_capacity: number | null
          euro_status: string | null
          fuel_type: string | null
          humber_bridge: boolean
          id: string
          last_refreshed_at: string | null
          london_auto_pay: boolean
          maintenance_notes: string | null
          make: string | null
          marked_for_export: boolean | null
          mersey_tunnel: boolean
          model: string | null
          mot_expiry_date: string | null
          mot_status: string | null
          next_inspection_due: string | null
          notes: string | null
          odometer_baseline_mi: number
          purchase_date: string | null
          purchase_mileage: number | null
          real_driving_emissions: string | null
          registration: string
          revenue_weight: number | null
          sold_date: string | null
          sold_mileage: number | null
          status: Database["public"]["Enums"]["vehicle_status"]
          tamar_bridge: boolean
          tax_due_date: string | null
          tax_status: string | null
          tyne_tunnel: boolean
          type_approval: string | null
          updated_at: string
          vehicle_type: string | null
          ves_raw: Json | null
          vin: string | null
          wheelplan: string | null
          year_of_manufacture: number | null
        }
        ComputedFields: never
        Insert: {
          assigned_driver_id?: string | null
          bike_spaces?: number | null
          clean_air_zones?: boolean
          co2_emissions?: number | null
          colour?: string | null
          created_at?: string
          created_by?: string | null
          dartford_crossing?: boolean
          date_of_last_v5c_issued?: string | null
          engine_capacity?: number | null
          euro_status?: string | null
          fuel_type?: string | null
          humber_bridge?: boolean
          id?: string
          last_refreshed_at?: string | null
          london_auto_pay?: boolean
          maintenance_notes?: string | null
          make?: string | null
          marked_for_export?: boolean | null
          mersey_tunnel?: boolean
          model?: string | null
          mot_expiry_date?: string | null
          mot_status?: string | null
          next_inspection_due?: string | null
          notes?: string | null
          odometer_baseline_mi?: number
          purchase_date?: string | null
          purchase_mileage?: number | null
          real_driving_emissions?: string | null
          registration: string
          revenue_weight?: number | null
          sold_date?: string | null
          sold_mileage?: number | null
          status?: Database["public"]["Enums"]["vehicle_status"]
          tamar_bridge?: boolean
          tax_due_date?: string | null
          tax_status?: string | null
          tyne_tunnel?: boolean
          type_approval?: string | null
          updated_at?: string
          vehicle_type?: string | null
          ves_raw?: Json | null
          vin?: string | null
          wheelplan?: string | null
          year_of_manufacture?: number | null
        }
        Update: {
          assigned_driver_id?: string | null
          bike_spaces?: number | null
          clean_air_zones?: boolean
          co2_emissions?: number | null
          colour?: string | null
          created_at?: string
          created_by?: string | null
          dartford_crossing?: boolean
          date_of_last_v5c_issued?: string | null
          engine_capacity?: number | null
          euro_status?: string | null
          fuel_type?: string | null
          humber_bridge?: boolean
          id?: string
          last_refreshed_at?: string | null
          london_auto_pay?: boolean
          maintenance_notes?: string | null
          make?: string | null
          marked_for_export?: boolean | null
          mersey_tunnel?: boolean
          model?: string | null
          mot_expiry_date?: string | null
          mot_status?: string | null
          next_inspection_due?: string | null
          notes?: string | null
          odometer_baseline_mi?: number
          purchase_date?: string | null
          purchase_mileage?: number | null
          real_driving_emissions?: string | null
          registration?: string
          revenue_weight?: number | null
          sold_date?: string | null
          sold_mileage?: number | null
          status?: Database["public"]["Enums"]["vehicle_status"]
          tamar_bridge?: boolean
          tax_due_date?: string | null
          tax_status?: string | null
          tyne_tunnel?: boolean
          type_approval?: string | null
          updated_at?: string
          vehicle_type?: string | null
          ves_raw?: Json | null
          vin?: string | null
          wheelplan?: string | null
          year_of_manufacture?: number | null
        }
        Relationships: []
      }
      warehouse_stock: {
        Row: {
          bay: string
          bike_brand: string | null
          bike_model: string | null
          bike_type: string | null
          bike_value: number | null
          component_category: string | null
          created_at: string
          deposited_at: string
          deposited_by: string | null
          dispatched_at: string | null
          frame_size: string | null
          id: string
          item_kind: Database["public"]["Enums"]["warehouse_item_kind"]
          item_notes: string | null
          linked_order_id: string | null
          position: number
          quantity: number
          site_id: string | null
          sku: string | null
          source_order_id: string | null
          spec: string | null
          status: Database["public"]["Enums"]["warehouse_stock_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bay: string
          bike_brand?: string | null
          bike_model?: string | null
          bike_type?: string | null
          bike_value?: number | null
          component_category?: string | null
          created_at?: string
          deposited_at?: string
          deposited_by?: string | null
          dispatched_at?: string | null
          frame_size?: string | null
          id?: string
          item_kind?: Database["public"]["Enums"]["warehouse_item_kind"]
          item_notes?: string | null
          linked_order_id?: string | null
          position: number
          quantity?: number
          site_id?: string | null
          sku?: string | null
          source_order_id?: string | null
          spec?: string | null
          status?: Database["public"]["Enums"]["warehouse_stock_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          bay?: string
          bike_brand?: string | null
          bike_model?: string | null
          bike_type?: string | null
          bike_value?: number | null
          component_category?: string | null
          created_at?: string
          deposited_at?: string
          deposited_by?: string | null
          dispatched_at?: string | null
          frame_size?: string | null
          id?: string
          item_kind?: Database["public"]["Enums"]["warehouse_item_kind"]
          item_notes?: string | null
          linked_order_id?: string | null
          position?: number
          quantity?: number
          site_id?: string | null
          sku?: string | null
          source_order_id?: string | null
          spec?: string | null
          status?: Database["public"]["Enums"]["warehouse_stock_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_stock_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_stock_source_order_id_fkey"
            columns: ["source_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_storage_charges: {
        Row: {
          amount_gbp: number
          created_at: string
          customer_id: string
          failure_reason: string | null
          id: string
          period_end: string
          period_number: number
          period_start: string
          quickbooks_invoice_id: string | null
          quickbooks_invoice_number: string | null
          status: string
          stock_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_gbp?: number
          created_at?: string
          customer_id: string
          failure_reason?: string | null
          id?: string
          period_end: string
          period_number: number
          period_start: string
          quickbooks_invoice_id?: string | null
          quickbooks_invoice_number?: string | null
          status?: string
          stock_id: string
          updated_at?: string
        }
        Update: {
          amount_gbp?: number
          created_at?: string
          customer_id?: string
          failure_reason?: string | null
          id?: string
          period_end?: string
          period_number?: number
          period_start?: string
          quickbooks_invoice_id?: string | null
          quickbooks_invoice_number?: string | null
          status?: string
          stock_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      webhook_configurations: {
        Row: {
          created_at: string | null
          endpoint_url: string
          events: string[] | null
          id: string
          is_active: boolean | null
          last_delivery_status: string | null
          last_error_message: string | null
          last_triggered_at: string | null
          name: string
          secret_hash: string
          secret_prefix: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          endpoint_url: string
          events?: string[] | null
          id?: string
          is_active?: boolean | null
          last_delivery_status?: string | null
          last_error_message?: string | null
          last_triggered_at?: string | null
          name: string
          secret_hash: string
          secret_prefix: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          endpoint_url?: string
          events?: string[] | null
          id?: string
          is_active?: boolean | null
          last_delivery_status?: string | null
          last_error_message?: string | null
          last_triggered_at?: string | null
          name?: string
          secret_hash?: string
          secret_prefix?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "webhook_configurations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_delivery_logs: {
        Row: {
          attempt_number: number | null
          delivered_at: string | null
          delivery_duration_ms: number | null
          event_type: string
          id: string
          oauth_client_id: string | null
          order_id: string | null
          payload: NonNullable<Json>
          response_body: string | null
          response_status: number | null
          success: boolean | null
          webhook_config_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_number?: number | null
          delivered_at?: string | null
          delivery_duration_ms?: number | null
          event_type: string
          id?: string
          oauth_client_id?: string | null
          order_id?: string | null
          payload: NonNullable<Json>
          response_body?: string | null
          response_status?: number | null
          success?: boolean | null
          webhook_config_id?: string | null
        }
        Update: {
          attempt_number?: number | null
          delivered_at?: string | null
          delivery_duration_ms?: number | null
          event_type?: string
          id?: string
          oauth_client_id?: string | null
          order_id?: string | null
          payload?: NonNullable<Json>
          response_body?: string | null
          response_status?: number | null
          success?: boolean | null
          webhook_config_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "webhook_delivery_logs_oauth_client_id_fkey"
            columns: ["oauth_client_id"]
            isOneToOne: false
            referencedRelation: "oauth_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "webhook_delivery_logs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "webhook_delivery_logs_webhook_config_id_fkey"
            columns: ["webhook_config_id"]
            isOneToOne: false
            referencedRelation: "webhook_configurations"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_invoice_batch_logs: {
        Row: {
          created_at: string
          eligible_count: number
          error_message: string | null
          failed_count: number
          id: string
          range_end: string | null
          range_label: string | null
          range_start: string | null
          report_error: string | null
          report_http_status: number | null
          report_recipient: string | null
          report_sent_at: string | null
          report_status: string | null
          run_completed_at: string | null
          run_started_at: string
          skipped_count: number
          status: string
          successful_count: number
          triggered_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          eligible_count?: number
          error_message?: string | null
          failed_count?: number
          id?: string
          range_end?: string | null
          range_label?: string | null
          range_start?: string | null
          report_error?: string | null
          report_http_status?: number | null
          report_recipient?: string | null
          report_sent_at?: string | null
          report_status?: string | null
          run_completed_at?: string | null
          run_started_at?: string
          skipped_count?: number
          status?: string
          successful_count?: number
          triggered_by?: string | null
        }
        Update: {
          created_at?: string
          eligible_count?: number
          error_message?: string | null
          failed_count?: number
          id?: string
          range_end?: string | null
          range_label?: string | null
          range_start?: string | null
          report_error?: string | null
          report_http_status?: number | null
          report_recipient?: string | null
          report_sent_at?: string | null
          report_status?: string | null
          run_completed_at?: string | null
          run_started_at?: string
          skipped_count?: number
          status?: string
          successful_count?: number
          triggered_by?: string | null
        }
        Relationships: []
      }
      weekly_plans: {
        Row: {
          created_at: string | null
          day_of_week: number
          driver_index: number
          id: string
          is_optimized: boolean | null
          job_data: NonNullable<Json>
          region: string | null
          total_distance_miles: number | null
          updated_at: string | null
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          day_of_week: number
          driver_index: number
          id?: string
          is_optimized?: boolean | null
          job_data?: NonNullable<Json>
          region?: string | null
          total_distance_miles?: number | null
          updated_at?: string | null
          week_start: string
        }
        Update: {
          created_at?: string | null
          day_of_week?: number
          driver_index?: number
          id?: string
          is_optimized?: boolean | null
          job_data?: NonNullable<Json>
          region?: string | null
          total_distance_miles?: number | null
          updated_at?: string | null
          week_start?: string
        }
        Relationships: []
      }
      workshop_messages: {
        Row: {
          body: string
          channel: string
          created_at: string
          cs_conversation_id: string | null
          direction: string
          email_fallback_at: string | null
          fallback_reason: string | null
          id: string
          inspection_id: string | null
          order_id: string | null
          provider_message_id: string | null
          read_at: string | null
          recipient_kind: string
          recipient_name: string | null
          sent_by_id: string | null
          sent_by_name: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          body: string
          channel: string
          created_at?: string
          cs_conversation_id?: string | null
          direction?: string
          email_fallback_at?: string | null
          fallback_reason?: string | null
          id?: string
          inspection_id?: string | null
          order_id?: string | null
          provider_message_id?: string | null
          read_at?: string | null
          recipient_kind: string
          recipient_name?: string | null
          sent_by_id?: string | null
          sent_by_name?: string | null
          status?: string
        }
        Update: {
          body?: string
          channel?: string
          created_at?: string
          cs_conversation_id?: string | null
          direction?: string
          email_fallback_at?: string | null
          fallback_reason?: string | null
          id?: string
          inspection_id?: string | null
          order_id?: string | null
          provider_message_id?: string | null
          read_at?: string | null
          recipient_kind?: string
          recipient_name?: string | null
          sent_by_id?: string | null
          sent_by_name?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "workshop_messages_cs_conversation_id_fkey"
            columns: ["cs_conversation_id"]
            isOneToOne: false
            referencedRelation: "cs_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workshop_messages_inspection_id_fkey"
            columns: ["inspection_id"]
            isOneToOne: false
            referencedRelation: "bicycle_inspections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workshop_messages_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      workshop_settings: {
        Row: {
          daily_capacity_minutes: number
          default_horizon_days: number
          default_repair_minutes: number
          hourly_rate_gbp: number
          id: number
          inspection_standard_minutes: number
          min_charge_gbp: number
          overdue_inspection_days: number
          overdue_parts_ordered_days: number
          overdue_parts_unordered_days: number
          overdue_repair_days: number
          redate_mode: string
          updated_at: string
          updated_by: string | null
          van_spaces_capacity: number
          working_days: string[]
        }
        ComputedFields: never
        Insert: {
          daily_capacity_minutes?: number
          default_horizon_days?: number
          default_repair_minutes?: number
          hourly_rate_gbp?: number
          id?: number
          inspection_standard_minutes?: number
          min_charge_gbp?: number
          overdue_inspection_days?: number
          overdue_parts_ordered_days?: number
          overdue_parts_unordered_days?: number
          overdue_repair_days?: number
          redate_mode?: string
          updated_at?: string
          updated_by?: string | null
          van_spaces_capacity?: number
          working_days?: string[]
        }
        Update: {
          daily_capacity_minutes?: number
          default_horizon_days?: number
          default_repair_minutes?: number
          hourly_rate_gbp?: number
          id?: number
          inspection_standard_minutes?: number
          min_charge_gbp?: number
          overdue_inspection_days?: number
          overdue_parts_ordered_days?: number
          overdue_parts_unordered_days?: number
          overdue_repair_days?: number
          redate_mode?: string
          updated_at?: string
          updated_by?: string | null
          van_spaces_capacity?: number
          working_days?: string[]
        }
        Relationships: []
      }
    }
    Views: {
      cs_canned_stats: {
        Row: {
          as_is: number | null
          auto_sent: number | null
          confidence: number | null
          edited: number | null
          flagged_wrong: number | null
          replaced: number | null
          response_id: string | null
          rewritten: number | null
          trial_agreed: number | null
          trial_reviewed: number | null
          trial_total: number | null
          uses: number | null
          window_uses: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      geography_columns: {
        Row: {
          coord_dimension: number | null
          f_geography_column: unknown
          f_table_catalog: unknown
          f_table_name: unknown
          f_table_schema: unknown
          srid: number | null
          type: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      geometry_columns: {
        Row: {
          coord_dimension: number | null
          f_geometry_column: unknown
          f_table_catalog: string | null
          f_table_name: unknown
          f_table_schema: unknown
          srid: number | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          coord_dimension?: number | null
          f_geometry_column?: unknown
          f_table_catalog?: string | null
          f_table_name?: unknown
          f_table_schema?: unknown
          srid?: number | null
          type?: string | null
        }
        Update: {
          coord_dimension?: number | null
          f_geometry_column?: unknown
          f_table_catalog?: string | null
          f_table_name?: unknown
          f_table_schema?: unknown
          srid?: number | null
          type?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      _availability_dates_error: { Args: { p_dates: Json }; Returns: string }
      _build_public_order_payload: {
        Args: {
          p_reveal_side?: string
          v_order: Omit<
            Database["public"]["Tables"]["orders"]["Row"],
            Database["public"]["Tables"]["orders"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      _can_mark_loading_attendance: { Args: { _uid: string }; Returns: boolean }
      _driver_loads_order: { Args: { _order: string }; Returns: boolean }
      _driver_stop_details: {
        Args: {
          p_assignment: string
          p_date: string
          p_order_id: string
          p_type: string
        }
        Returns: Json
      }
      _driver_stop_file_ok: { Args: { _name: string }; Returns: boolean }
      _failed_leg_status: {
        Args: {
          o: Omit<
            Database["public"]["Tables"]["orders"]["Row"],
            Database["public"]["Tables"]["orders"]["ComputedFields"]
          >
          p_leg: string
        }
        Returns: Database["public"]["Enums"]["order_status"]
      }
      _forecast_area: { Args: { p_addr: Json }; Returns: string }
      _free_bay_slots: {
        Args: { p_locs: Json; p_order_id: string }
        Returns: Json
      }
      _inspection_booked_frame_size: {
        Args: {
          p_insp: Omit<
            Database["public"]["Tables"]["bicycle_inspections"]["Row"],
            Database["public"]["Tables"]["bicycle_inspections"]["ComputedFields"]
          >
        }
        Returns: string
      }
      _is_auto_order_comment: { Args: { p_comment: string }; Returns: boolean }
      _is_workshop_staff: { Args: { _uid: string }; Returns: boolean }
      _label_staff_role: { Args: { _uid: string }; Returns: string }
      _normalise_postcode: { Args: { p: string }; Returns: string }
      _order_repair_payment_hold: {
        Args: { p_order_id: string }
        Returns: Json
      }
      _parts_consume_van: {
        Args: { p_job: string; p_lines: Json; p_log: string; p_vehicle: string }
        Returns: number
      }
      _parts_move: {
        Args: {
          p_invoice?: string
          p_issue?: string
          p_item: string
          p_job?: string
          p_log?: string
          p_movement: string
          p_qty: number
          p_reason?: string
          p_reserved: number
          p_unit_cost?: number
          p_vehicle?: string
        }
        Returns: {
          archived_at: string | null
          barcode: string | null
          barcode_key: string | null
          brand: string | null
          capacity_litres: number | null
          category: string | null
          created_at: string
          created_by: string | null
          id: string
          is_bulk: boolean
          kind: string
          location: string | null
          low_stock_alerted_at: string | null
          low_stock_level: number | null
          name: string
          notes: string | null
          part_number: string | null
          quantity: number
          reserved_qty: number
          sell_price: number | null
          supplier: string | null
          unit_cost: number | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "parts_inventory_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      _parts_search_words: { Args: { p_text: string }; Returns: string }
      _parts_supplier_customer_price: {
        Args: {
          p_exempt: boolean
          p_srp: number
          p_srp_inc: boolean
          p_trade: number
          p_trade_inc: boolean
        }
        Returns: number
      }
      _parts_supplier_import_check: {
        Args: { p_import: string }
        Returns: {
          changed_count: number | null
          column_map: Json | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          delisted_count: number | null
          expected_rows: number
          file_name: string | null
          finished_at: string | null
          id: string
          new_count: number | null
          price_only: boolean
          row_count: number | null
          source: string
          status: string
          supplier_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "parts_supplier_imports"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      _parts_supplier_import_counts: {
        Args: { p_import: string; p_supplier: string }
        Returns: Json
      }
      _parts_supplier_search_run: {
        Args: {
          p_brand: string
          p_category: string
          p_include_delisted: boolean
          p_kind: string
          p_limit: number
          p_offset: number
          p_query: string
          p_sort: string
          p_stock: string
          p_supplier: string
        }
        Returns: {
          barcode: string
          brand: string
          category: string
          delisted_at: string
          fuzzy: boolean
          has_details: boolean
          id: string
          image_url: string
          name: string
          price_breaks: Json
          product_code: string
          srp: number
          srp_includes_vat: boolean
          stock: string
          supplier_id: string
          supplier_name: string
          total_count: number
          trade_includes_vat: boolean
          trade_price: number
          vat_exempt: boolean
        }[]
      }
      _postgis_deprecate: {
        Args: { newname: string; oldname: string; version: string }
        Returns: undefined
      }
      _postgis_index_extent: {
        Args: { col: string; tbl: unknown }
        Returns: unknown
      }
      _postgis_pgsql_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      _postgis_scripts_pgsql_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      _postgis_selectivity: {
        Args: { att_name: string; geom: unknown; mode?: string; tbl: unknown }
        Returns: number
      }
      _postgis_stats: {
        Args: { ""?: string; att_name: string; tbl: unknown }
        Returns: string
      }
      _st_3dintersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_containsproperly: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_crosses: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_dwithin: {
        Args: {
          geog1: unknown
          geog2: unknown
          tolerance: number
          use_spheroid?: boolean
        }
        Returns: boolean
      }
      _st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_intersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_linecrossingdirection: {
        Args: { line1: unknown; line2: unknown }
        Returns: number
      }
      _st_longestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      _st_maxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      _st_orderingequals: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_sortablehash: { Args: { geom: unknown }; Returns: number }
      _st_touches: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_voronoi: {
        Args: {
          clip?: unknown
          g1: unknown
          return_polygons?: boolean
          tolerance?: number
        }
        Returns: unknown
      }
      _st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _van_load_json: { Args: { p_assignment: string }; Returns: Json }
      _van_load_sync: { Args: { p_assignment: string }; Returns: undefined }
      _van_signoff_json: { Args: { p_assignment: string }; Returns: Json }
      _yard_check: {
        Args: { p_accuracy: number; p_lat: number; p_lon: number }
        Returns: Json
      }
      accept_inspection_upsell: { Args: { p_token: string }; Returns: Json }
      addauth: { Args: { "": string }; Returns: boolean }
      addgeometrycolumn:
        | {
            Args: {
              catalog_name: string
              column_name: string
              new_dim: number
              new_srid_in: number
              new_type: string
              schema_name: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              new_dim: number
              new_srid: number
              new_type: string
              schema_name: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              new_dim: number
              new_srid: number
              new_type: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
      admin_create_oauth_client: {
        Args: {
          p_contact_email?: string
          p_logo_url?: string
          p_name: string
          p_redirect_uris: string[]
        }
        Returns: {
          client_id: string
          client_secret: string
          id: string
        }[]
      }
      admin_generate_api_key: {
        Args: { customer_id: string; key_name: string }
        Returns: {
          api_key: string
          key_id: string
        }[]
      }
      admin_generate_webhook_secret: {
        Args: {
          p_endpoint_url: string
          p_events: string[]
          p_name: string
          p_user_id: string
        }
        Returns: {
          config_id: string
          webhook_secret: string
        }[]
      }
      admin_revoke_api_key: { Args: { key_id: string }; Returns: boolean }
      admin_revoke_webhook: { Args: { p_config_id: string }; Returns: boolean }
      admin_set_oauth_client_webhook: {
        Args: {
          p_client_uuid: string
          p_events: string[]
          p_regenerate_secret?: boolean
          p_webhook_url: string
        }
        Returns: string
      }
      admin_update_account_status: {
        Args: { status: string; user_id: string }
        Returns: boolean
      }
      apply_leg_completion: {
        Args: { p_event: Json; p_order_id: string; p_patch: Json }
        Returns: undefined
      }
      apply_shipday_tracking: {
        Args: {
          p_delivery_id?: string
          p_event?: Json
          p_order_id: string
          p_pickup_id?: string
          p_set_created_at?: boolean
        }
        Returns: undefined
      }
      assign_inspection_mechanic: {
        Args: { p_inspection_id: string; p_mechanic_id: string }
        Returns: undefined
      }
      can_manage_review: { Args: { _cycle_id: string }; Returns: boolean }
      can_see_all_tasks: { Args: { _uid: string }; Returns: boolean }
      can_see_fleet_warnings: { Args: { _uid: string }; Returns: boolean }
      can_view_review: { Args: { _cycle_id: string }; Returns: boolean }
      cancelled_invoiced_orders: {
        Args: Record<PropertyKey, never>
        Returns: {
          cancelled_at: string
          customer_name: string
          had_failed_collection: boolean
          invoice_date: string
          last_failed_collection_at: string
          order_created_at: string
          order_id: string
          quickbooks_invoice_id: string
          quickbooks_invoice_number: string
          quickbooks_invoice_url: string
          resolution_note: string
          resolved_at: string
          timing: string
          tracking_number: string
          transport_net_amount: number
        }[]
      }
      cleanup_expired_oauth: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_integration_call_logs: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      create_stock_from_storage_order: {
        Args: { p_order_id: string }
        Returns: string
      }
      create_webhook_secret: {
        Args: { p_name: string; p_secret: string }
        Returns: string
      }
      cs_canned_confidence_of: {
        Args: { p_id: string }
        Returns: {
          confidence: number
          uses: number
          window_uses: number
        }[]
      }
      cs_clear_guaranteed_date: { Args: { p_order_id: string }; Returns: Json }
      cs_edit_tracking_step: {
        Args: {
          p_action: string
          p_event: string
          p_index: number
          p_new_url?: string
          p_order_id: string
          p_timestamp: string
          p_url?: string
        }
        Returns: Json
      }
      cs_mark_collection_failed: {
        Args: {
          p_index?: number
          p_order_id: string
          p_reason?: string
          p_reason_code?: string
          p_timestamp?: string
        }
        Returns: Json
      }
      cs_pick_queue_assignee: { Args: { p_queue_id: string }; Returns: string }
      cs_set_guaranteed_date: {
        Args: {
          p_amount: number
          p_collection_date: string
          p_delivery_date: string
          p_note: string
          p_order_id: string
          p_payer: string
          p_type: string
        }
        Returns: Json
      }
      cs_set_pay_on_delivery: {
        Args: { p_needed: boolean; p_order_id: string; p_phone: string }
        Returns: Json
      }
      cs_update_order_bikes: {
        Args: { p_bikes: Json; p_order_id: string }
        Returns: boolean
      }
      cs_update_order_item_extras: {
        Args: {
          p_collection_code: string
          p_customer_order_number: string
          p_is_ebay: boolean
          p_order_id: string
        }
        Returns: boolean
      }
      cs_update_work_address: {
        Args: {
          p_order_id: string
          p_side: string
          p_work_address: Json
          p_work_dates: Json
        }
        Returns: Json
      }
      customer_profitability_data: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      delivery_ratings_data: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      demand_forecast_data: { Args: { p_week_start: string }; Returns: Json }
      difficult_areas_geojson: {
        Args: Record<PropertyKey, never>
        Returns: {
          geojson: Json
          id: string
          max_route_hours: number
          name: string
        }[]
      }
      disablelongtransactions: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      dismiss_misallocated: { Args: { p_order_id: string }; Returns: undefined }
      driver_app_rollout: { Args: Record<PropertyKey, never>; Returns: Json }
      driver_can_prove_order: {
        Args: { _captured: string; _order_id: string }
        Returns: boolean
      }
      driver_can_upload_proof_file: {
        Args: { _name: string }
        Returns: boolean
      }
      driver_load_missing: { Args: { p_item: string }; Returns: string }
      driver_load_tick: {
        Args: { p_checks?: Json; p_item: string; p_via: string }
        Returns: boolean
      }
      driver_request_loader_check: {
        Args: { p_assignment: string }
        Returns: string
      }
      driver_start_route: {
        Args: {
          p_accuracy?: number
          p_assignment_id: string
          p_lat?: number
          p_lon?: number
        }
        Returns: string
      }
      driver_start_shift: {
        Args: {
          p_accuracy?: number
          p_assignment: string
          p_lat: number
          p_lon: number
        }
        Returns: Json
      }
      driver_today_stops: { Args: { p_date: string }; Returns: Json }
      driver_yard_day: { Args: { p_date: string }; Returns: Json }
      dropgeometrycolumn:
        | {
            Args: {
              catalog_name: string
              column_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | { Args: { column_name: string; table_name: string }; Returns: string }
      dropgeometrytable:
        | {
            Args: {
              catalog_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | { Args: { schema_name: string; table_name: string }; Returns: string }
        | { Args: { table_name: string }; Returns: string }
      enablelongtransactions: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      fail_leg: {
        Args: {
          p_actor_id?: string
          p_actor_name?: string
          p_ask_dates?: boolean
          p_comment?: string
          p_event: Json
          p_holder?: string
          p_leg: string
          p_order_id: string
        }
        Returns: Json
      }
      fleet_bulk_log_service: { Args: { p_items: Json }; Returns: number }
      fleet_notify: {
        Args: { p_action: string; p_id: string }
        Returns: undefined
      }
      fleet_route_day: {
        Args: { p_date: string }
        Returns: {
          driver_name: string
          job_locations: Json
          mileage: number
          planned_stops: Json
          registration: string
          route_name: string
          saved_route_id: string
          start_time: string
          timeslip_id: string
          total_hours: number
          total_stops: number
          vehicle_id: string
        }[]
      }
      fleet_staff_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
        }[]
      }
      fleet_vehicle_warnings: {
        Args: { p_vehicle_ids: string[] }
        Returns: {
          code: string
          level: string
          message: string
          registration: string
          vehicle_id: string
        }[]
      }
      fuel_card_roll_prices: { Args: { p_card_id?: string }; Returns: number }
      geometry: { Args: { "": string }; Returns: unknown }
      geometry_above: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_below: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_cmp: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_contained_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_contains_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_distance_box: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_distance_centroid: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_eq: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_ge: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_gt: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_le: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_left: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_lt: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overabove: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overbelow: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overlaps_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overleft: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overright: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_right: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_same: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_same_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_within: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geomfromewkt: { Args: { "": string }; Returns: unknown }
      get_booking_account_names: {
        Args: { p_user_ids: string[] }
        Returns: {
          display_name: string
          email: string
          id: string
        }[]
      }
      get_business_accounts_for_admin: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_status:
            | Database["public"]["Enums"]["account_status_type"]
            | null
          accounts_email: string | null
          address_line_1: string | null
          address_line_2: string | null
          annual_leave_days: number
          available_hours: number | null
          city: string | null
          company_name: string | null
          country: string | null
          county: string | null
          created_at: string
          default_vehicle_id: string | null
          depot_id: string | null
          email: string | null
          hourly_rate: number | null
          id: string
          is_active: boolean | null
          is_business: boolean | null
          is_test_account: boolean
          large_bike_rate_code: string | null
          large_bike_rate_from: string | null
          large_bike_rate_price: number | null
          latitude: number | null
          leave_year_start: string
          licence_back_path: string | null
          licence_check_code_path: string | null
          licence_expiry: string | null
          licence_front_path: string | null
          licence_number: string | null
          licence_updated_at: string | null
          longitude: number | null
          name: string | null
          opening_hours: Json | null
          pay_type: string
          per_mile_rate: number | null
          phone: string | null
          postal_code: string | null
          quickbooks_customer_id: string | null
          role: Database["public"]["Enums"]["user_role"]
          shipday_driver_id: string | null
          shipday_driver_name: string | null
          shipday_temp_driver_id: string | null
          shipday_temp_driver_name: string | null
          show_sender_on_label: boolean
          special_rate_code: string | null
          special_rate_price: number | null
          table_preferences: Json | null
          task_notifications_seen_at: string | null
          updated_at: string
          uses_inhouse_app: boolean
          uses_own_van: boolean | null
          van_allowance: number | null
          website: string | null
          workshop_hourly_rate: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_business_opening_hours: {
        Args: { user_ids: string[] }
        Returns: {
          accounts_email: string
          email: string
          id: string
          is_business: boolean
          opening_hours: Json
        }[]
      }
      get_cron_secret: { Args: Record<PropertyKey, never>; Returns: string }
      get_my_connected_apps: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: Json
          app_name: string
          connected_at: string
          grant_id: string
          last_used_at: string
          logo_url: string
        }[]
      }
      get_my_pending_availability_orders: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_ni_partner_job: {
        Args: { p_order_id: string; p_token: string }
        Returns: Json
      }
      get_oauth_client_public: {
        Args: { p_client_id: string; p_redirect_uri: string }
        Returns: Json
      }
      get_planning_vans: {
        Args: Record<PropertyKey, never>
        Returns: {
          bike_spaces: number
          id: string
          name: string
          status: string
        }[]
      }
      get_public_inspection_approval: {
        Args: { p_inspection_id: string }
        Returns: Json
      }
      get_public_inspection_summary: {
        Args: { order_identifier: string }
        Returns: Json
      }
      get_public_order: { Args: { p_identifier: string }; Returns: Json }
      get_public_order_with_proof: {
        Args: { p_identifier: string; p_postcode: string }
        Returns: Json
      }
      get_public_repair_offer: { Args: { p_order_id: string }; Returns: Json }
      get_rota_absences: {
        Args: { p_from: string; p_to: string }
        Returns: {
          cancel_requested: boolean
          driver_id: string
          end_date: string
          id: string
          start_date: string
          status: string
          type: string
        }[]
      }
      get_user_role: {
        Args: { user_id: string }
        Returns: Database["public"]["Enums"]["user_role"]
      }
      get_vault_secret: { Args: { secret_name: string }; Returns: string }
      get_webhook_event_for_status: {
        Args: { new_status: string; old_status: string }
        Returns: string
      }
      gettransactionid: { Args: Record<PropertyKey, never>; Returns: unknown }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["user_role"]
          _user_id: string
        }
        Returns: boolean
      }
      inspection_invoice_begin: {
        Args: {
          p_inspection_id: string
          p_issue_ids: string[]
          p_payer: string
        }
        Returns: Json
      }
      inspection_invoice_finish: {
        Args: {
          p_batch_id: string
          p_invoice: Json
          p_url: string
          p_user_id: string
        }
        Returns: undefined
      }
      inspection_mechanics: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
          on_shift: boolean
        }[]
      }
      invoice_check_cutoff: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      invoke_backfill_shipday_jobs: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_bike_category_export: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_caz_daily_check: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_cs_resend_fetch: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_custom_email_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_delivery_rating_run: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_expire_availability: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_ferry_partner_notification: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      invoke_fleet_daily_digest: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_fuel_finder_refresh: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_fuel_price_reminder: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_generate_recurring_tasks: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_generate_timeslips: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_inspection_upsell_run: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_internal_report: { Args: { p_report: string }; Returns: undefined }
      invoke_invoice_payment_sync: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_payroll_weekly: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_process_scheduled_announcements: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_refresh_vehicles: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_send_order_updates: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_weekly_invoice_batch: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_workshop_overdue_digest: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      is_account_approved: { Args: { user_id: string }; Returns: boolean }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_admin_or_sales: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_build_staff: { Args: { _user_id: string }; Returns: boolean }
      is_current_user_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_fleet_staff: { Args: { _uid: string }; Returns: boolean }
      is_internal_staff: { Args: { _user_id: string }; Returns: boolean }
      is_office_staff: { Args: { _user_id: string }; Returns: boolean }
      is_review_employee_stage: {
        Args: {
          _cycle_id: string
          _stages: Database["public"]["Enums"]["review_stage"][]
        }
        Returns: boolean
      }
      is_timeslip_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      issue_set_supplier_part: {
        Args: { p_issue: string; p_price_id: string; p_qty?: number }
        Returns: undefined
      }
      kb_viewer_can_edit: { Args: Record<PropertyKey, never>; Returns: boolean }
      kb_viewer_is_driver_only: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      label_lookup: {
        Args: { p_lat?: number; p_lon?: number; p_ref: string }
        Returns: Json
      }
      label_scan_action: {
        Args: {
          p_action: string
          p_detail?: string
          p_lat?: number
          p_lon?: number
          p_order_id: string
        }
        Returns: boolean
      }
      list_internal_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          id: string
          is_active: boolean
          name: string
        }[]
      }
      load_orders_onto_van: {
        Args: { p_order_ids: string[] }
        Returns: string[]
      }
      loader_check_item: {
        Args: { p_item: string; p_via: string }
        Returns: boolean
      }
      loader_sign_off: { Args: { p_assignment: string }; Returns: string }
      loader_van_check: { Args: { p_assignment: string }; Returns: Json }
      loader_vans: { Args: { p_date: string }; Returns: Json }
      loading_attendance_for_date: {
        Args: { p_date: string }
        Returns: {
          driver_id: string
          driver_name: string
          is_active: boolean
          marked_at: string
          marked_by_name: string
          on_time: boolean
          shipday_driver_name: string
        }[]
      }
      loading_staff_directory: {
        Args: { p_role: string }
        Returns: {
          email: string
          id: string
          name: string
          phone: string
        }[]
      }
      longtransactionsenabled: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      my_overdue_invoices: {
        Args: Record<PropertyKey, never>
        Returns: {
          balance: number
          days_overdue: number
          doc_number: string
          due_date: string
        }[]
      }
      my_profile_guard: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_status: Database["public"]["Enums"]["account_status_type"]
          role: Database["public"]["Enums"]["user_role"]
        }[]
      }
      next_cs_ticket_ref: { Args: Record<PropertyKey, never>; Returns: string }
      next_custom_repair_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      optout_inspection_upsell: { Args: { p_token: string }; Returns: Json }
      override_bay_slot: {
        Args: { p_bay: string; p_order_id: string; p_pos: number }
        Returns: number
      }
      parts_analytics_data: { Args: { p_kind?: string }; Returns: Json }
      parts_barcode_lookup: {
        Args: { p_code: string; p_kind: string }
        Returns: Json
      }
      parts_can_manage: {
        Args: { _kind: string; _uid: string }
        Returns: boolean
      }
      parts_can_view: {
        Args: { _kind: string; _uid: string }
        Returns: boolean
      }
      parts_stock_adjust: {
        Args: { p_item: string; p_new_qty: number; p_reason: string }
        Returns: number
      }
      parts_stock_notify: { Args: { p_item: string }; Returns: undefined }
      parts_stock_receive: {
        Args: { p_invoice?: Json; p_kind: string; p_lines: Json }
        Returns: Json
      }
      parts_stock_use_on_van: {
        Args: {
          p_lines: Json
          p_maintenance_log_id?: string
          p_repair_job_id?: string
        }
        Returns: number
      }
      parts_supplier_filters: {
        Args: {
          p_include_delisted?: boolean
          p_kind?: string
          p_supplier?: string
        }
        Returns: Json
      }
      parts_supplier_import_cancel: {
        Args: { p_import: string }
        Returns: undefined
      }
      parts_supplier_import_finish: {
        Args: { p_import: string }
        Returns: Json
      }
      parts_supplier_import_preview: {
        Args: { p_import: string }
        Returns: Json
      }
      parts_supplier_import_rows: {
        Args: { p_import: string; p_rows: Json }
        Returns: number
      }
      parts_supplier_import_start: {
        Args: {
          p_column_map: Json
          p_expected_rows: number
          p_file_name: string
          p_price_only?: boolean
          p_supplier: string
        }
        Returns: string
      }
      parts_supplier_search: {
        Args: {
          p_brand?: string
          p_category?: string
          p_include_delisted?: boolean
          p_kind?: string
          p_limit?: number
          p_offset?: number
          p_query: string
          p_sort?: string
          p_stock?: string
          p_supplier?: string
        }
        Returns: {
          barcode: string
          brand: string
          category: string
          delisted_at: string
          fuzzy: boolean
          has_details: boolean
          id: string
          image_url: string
          name: string
          price_breaks: Json
          product_code: string
          srp: number
          srp_includes_vat: boolean
          stock: string
          supplier_id: string
          supplier_name: string
          total_count: number
          trade_includes_vat: boolean
          trade_price: number
          vat_exempt: boolean
        }[]
      }
      payroll_invoke: { Args: { p_body: Json }; Returns: undefined }
      populate_geometry_columns:
        | { Args: { tbl_oid: unknown; use_typmod?: boolean }; Returns: number }
        | { Args: { use_typmod?: boolean }; Returns: string }
      postgis_constraint_dims: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: number
      }
      postgis_constraint_srid: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: number
      }
      postgis_constraint_type: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: string
      }
      postgis_extensions_upgrade: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_full_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_geos_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_lib_build_date: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_lib_revision: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_lib_version: { Args: Record<PropertyKey, never>; Returns: string }
      postgis_libjson_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_liblwgeom_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_libprotobuf_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_libxml_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_proj_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_scripts_build_date: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_scripts_installed: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_scripts_released: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_svn_version: { Args: Record<PropertyKey, never>; Returns: string }
      postgis_type_name: {
        Args: {
          coord_dimension: number
          geomname: string
          use_new_name?: boolean
        }
        Returns: string
      }
      postgis_version: { Args: Record<PropertyKey, never>; Returns: string }
      postgis_wagyu_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      public_set_stop_notes: {
        Args: { p_notes: string; p_order_id: string; p_side: string }
        Returns: Json
      }
      recompute_inspection_stage: {
        Args: { p_inspection_id: string }
        Returns: undefined
      }
      resolve_oauth_token_grant: {
        Args: { access_token: string }
        Returns: string
      }
      revoke_oauth_grant: { Args: { p_grant_id: string }; Returns: boolean }
      scheduling_business_context: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      set_driver_loading_attendance: {
        Args: { p_date: string; p_driver_id: string; p_on_time: boolean }
        Returns: Json
      }
      set_my_connected_app_address: {
        Args: { p_address: Json; p_grant_id: string }
        Returns: boolean
      }
      set_order_availability:
        | {
            Args: {
              p_dates: Json
              p_notes: string
              p_order_id: string
              p_postcode?: string
              p_side: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_alt_location?: Json
              p_dates: Json
              p_notes: string
              p_order_id: string
              p_postcode?: string
              p_side: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_alt_location?: Json
              p_dates: Json
              p_lat?: number
              p_lon?: number
              p_notes: string
              p_order_id: string
              p_postcode?: string
              p_side: string
            }
            Returns: Json
          }
      st_3dclosestpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3ddistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_3dintersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_3dlongestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3dmakebox: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3dmaxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_3dshortestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_addpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_angle:
        | { Args: { line1: unknown; line2: unknown }; Returns: number }
        | {
            Args: { pt1: unknown; pt2: unknown; pt3: unknown; pt4?: unknown }
            Returns: number
          }
      st_area:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number }
      st_asencodedpolyline: {
        Args: { geom: unknown; nprecision?: number }
        Returns: string
      }
      st_asewkt: { Args: { "": string }; Returns: string }
      st_asgeojson:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | {
            Args: {
              geom_column?: string
              maxdecimaldigits?: number
              pretty_bool?: boolean
              r: Record<string, unknown>
            }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_asgml:
        | {
            Args: {
              geog: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
            }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
        | {
            Args: {
              geog: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
              version: number
            }
            Returns: string
          }
        | {
            Args: {
              geom: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
              version: number
            }
            Returns: string
          }
      st_askml:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; nprefix?: string }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; nprefix?: string }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_aslatlontext: {
        Args: { geom: unknown; tmpl?: string }
        Returns: string
      }
      st_asmarc21: { Args: { format?: string; geom: unknown }; Returns: string }
      st_asmvtgeom: {
        Args: {
          bounds: unknown
          buffer?: number
          clip_geom?: boolean
          extent?: number
          geom: unknown
        }
        Returns: unknown
      }
      st_assvg:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; rel?: number }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; rel?: number }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_astext: { Args: { "": string }; Returns: string }
      st_astwkb:
        | {
            Args: {
              geom: unknown
              prec?: number
              prec_m?: number
              prec_z?: number
              with_boxes?: boolean
              with_sizes?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              geom: unknown[]
              ids: number[]
              prec?: number
              prec_m?: number
              prec_z?: number
              with_boxes?: boolean
              with_sizes?: boolean
            }
            Returns: string
          }
      st_asx3d: {
        Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
        Returns: string
      }
      st_azimuth:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: number }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
      st_boundingdiagonal: {
        Args: { fits?: boolean; geom: unknown }
        Returns: unknown
      }
      st_buffer:
        | {
            Args: { geom: unknown; options?: string; radius: number }
            Returns: unknown
          }
        | {
            Args: { geom: unknown; quadsegs: number; radius: number }
            Returns: unknown
          }
      st_centroid: { Args: { "": string }; Returns: unknown }
      st_clipbybox2d: {
        Args: { box: unknown; geom: unknown }
        Returns: unknown
      }
      st_closestpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_collect: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
      st_concavehull: {
        Args: {
          param_allow_holes?: boolean
          param_geom: unknown
          param_pctconvex: number
        }
        Returns: unknown
      }
      st_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_containsproperly: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_coorddim: { Args: { geometry: unknown }; Returns: number }
      st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_crosses: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_curvetoline: {
        Args: { flags?: number; geom: unknown; tol?: number; toltype?: number }
        Returns: unknown
      }
      st_delaunaytriangles: {
        Args: { flags?: number; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_difference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_disjoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_distance:
        | {
            Args: { geog1: unknown; geog2: unknown; use_spheroid?: boolean }
            Returns: number
          }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
      st_distancesphere:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
        | {
            Args: { geom1: unknown; geom2: unknown; radius: number }
            Returns: number
          }
      st_distancespheroid: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_dwithin: {
        Args: {
          geog1: unknown
          geog2: unknown
          tolerance: number
          use_spheroid?: boolean
        }
        Returns: boolean
      }
      st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_expand:
        | { Args: { box: unknown; dx: number; dy: number }; Returns: unknown }
        | {
            Args: { box: unknown; dx: number; dy: number; dz?: number }
            Returns: unknown
          }
        | {
            Args: {
              dm?: number
              dx: number
              dy: number
              dz?: number
              geom: unknown
            }
            Returns: unknown
          }
      st_force3d: { Args: { geom: unknown; zvalue?: number }; Returns: unknown }
      st_force3dm: {
        Args: { geom: unknown; mvalue?: number }
        Returns: unknown
      }
      st_force3dz: {
        Args: { geom: unknown; zvalue?: number }
        Returns: unknown
      }
      st_force4d: {
        Args: { geom: unknown; mvalue?: number; zvalue?: number }
        Returns: unknown
      }
      st_generatepoints:
        | { Args: { area: unknown; npoints: number }; Returns: unknown }
        | {
            Args: { area: unknown; npoints: number; seed: number }
            Returns: unknown
          }
      st_geogfromtext: { Args: { "": string }; Returns: unknown }
      st_geographyfromtext: { Args: { "": string }; Returns: unknown }
      st_geohash:
        | { Args: { geog: unknown; maxchars?: number }; Returns: string }
        | { Args: { geom: unknown; maxchars?: number }; Returns: string }
      st_geomcollfromtext: { Args: { "": string }; Returns: unknown }
      st_geometricmedian: {
        Args: {
          fail_if_not_converged?: boolean
          g: unknown
          max_iter?: number
          tolerance?: number
        }
        Returns: unknown
      }
      st_geometryfromtext: { Args: { "": string }; Returns: unknown }
      st_geomfromewkt: { Args: { "": string }; Returns: unknown }
      st_geomfromgeojson:
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": string }; Returns: unknown }
      st_geomfromgml: { Args: { "": string }; Returns: unknown }
      st_geomfromkml: { Args: { "": string }; Returns: unknown }
      st_geomfrommarc21: { Args: { marc21xml: string }; Returns: unknown }
      st_geomfromtext: { Args: { "": string }; Returns: unknown }
      st_gmltosql: { Args: { "": string }; Returns: unknown }
      st_hasarc: { Args: { geometry: unknown }; Returns: boolean }
      st_hausdorffdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_hexagon: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number }
        Returns: unknown
      }
      st_hexagongrid: {
        Args: { bounds: unknown; size: number }
        Returns: Record<string, unknown>[]
      }
      st_interpolatepoint: {
        Args: { line: unknown; point: unknown }
        Returns: number
      }
      st_intersection: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_intersects:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_isvaliddetail: {
        Args: { flags?: number; geom: unknown }
        Returns: Database["public"]["CompositeTypes"]["valid_detail"]
        SetofOptions: {
          from: "*"
          to: "valid_detail"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      st_length:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number }
      st_letters: { Args: { font?: Json; letters: string }; Returns: unknown }
      st_linecrossingdirection: {
        Args: { line1: unknown; line2: unknown }
        Returns: number
      }
      st_linefromencodedpolyline: {
        Args: { nprecision?: number; txtin: string }
        Returns: unknown
      }
      st_linefromtext: { Args: { "": string }; Returns: unknown }
      st_linelocatepoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_linetocurve: { Args: { geometry: unknown }; Returns: unknown }
      st_locatealong: {
        Args: { geometry: unknown; leftrightoffset?: number; measure: number }
        Returns: unknown
      }
      st_locatebetween: {
        Args: {
          frommeasure: number
          geometry: unknown
          leftrightoffset?: number
          tomeasure: number
        }
        Returns: unknown
      }
      st_locatebetweenelevations: {
        Args: { fromelevation: number; geometry: unknown; toelevation: number }
        Returns: unknown
      }
      st_longestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makebox2d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makeline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makevalid: {
        Args: { geom: unknown; params: string }
        Returns: unknown
      }
      st_maxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_minimumboundingcircle: {
        Args: { inputgeom: unknown; segs_per_quarter?: number }
        Returns: unknown
      }
      st_mlinefromtext: { Args: { "": string }; Returns: unknown }
      st_mpointfromtext: { Args: { "": string }; Returns: unknown }
      st_mpolyfromtext: { Args: { "": string }; Returns: unknown }
      st_multilinestringfromtext: { Args: { "": string }; Returns: unknown }
      st_multipointfromtext: { Args: { "": string }; Returns: unknown }
      st_multipolygonfromtext: { Args: { "": string }; Returns: unknown }
      st_node: { Args: { g: unknown }; Returns: unknown }
      st_normalize: { Args: { geom: unknown }; Returns: unknown }
      st_offsetcurve: {
        Args: { distance: number; line: unknown; params?: string }
        Returns: unknown
      }
      st_orderingequals: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_perimeter: {
        Args: { geog: unknown; use_spheroid?: boolean }
        Returns: number
      }
      st_pointfromtext: { Args: { "": string }; Returns: unknown }
      st_pointm: {
        Args: {
          mcoordinate: number
          srid?: number
          xcoordinate: number
          ycoordinate: number
        }
        Returns: unknown
      }
      st_pointz: {
        Args: {
          srid?: number
          xcoordinate: number
          ycoordinate: number
          zcoordinate: number
        }
        Returns: unknown
      }
      st_pointzm: {
        Args: {
          mcoordinate: number
          srid?: number
          xcoordinate: number
          ycoordinate: number
          zcoordinate: number
        }
        Returns: unknown
      }
      st_polyfromtext: { Args: { "": string }; Returns: unknown }
      st_polygonfromtext: { Args: { "": string }; Returns: unknown }
      st_project: {
        Args: { azimuth: number; distance: number; geog: unknown }
        Returns: unknown
      }
      st_quantizecoordinates: {
        Args: {
          g: unknown
          prec_m?: number
          prec_x: number
          prec_y?: number
          prec_z?: number
        }
        Returns: unknown
      }
      st_reduceprecision: {
        Args: { geom: unknown; gridsize: number }
        Returns: unknown
      }
      st_relate: { Args: { geom1: unknown; geom2: unknown }; Returns: string }
      st_removerepeatedpoints: {
        Args: { geom: unknown; tolerance?: number }
        Returns: unknown
      }
      st_segmentize: {
        Args: { geog: unknown; max_segment_length: number }
        Returns: unknown
      }
      st_setsrid:
        | { Args: { geog: unknown; srid: number }; Returns: unknown }
        | { Args: { geom: unknown; srid: number }; Returns: unknown }
      st_sharedpaths: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_shortestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_simplifypolygonhull: {
        Args: { geom: unknown; is_outer?: boolean; vertex_fraction: number }
        Returns: unknown
      }
      st_split: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
      st_square: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number }
        Returns: unknown
      }
      st_squaregrid: {
        Args: { bounds: unknown; size: number }
        Returns: Record<string, unknown>[]
      }
      st_srid:
        | { Args: { geog: unknown }; Returns: number }
        | { Args: { geom: unknown }; Returns: number }
      st_subdivide: {
        Args: { geom: unknown; gridsize?: number; maxvertices?: number }
        Returns: unknown[]
      }
      st_swapordinates: {
        Args: { geom: unknown; ords: unknown }
        Returns: unknown
      }
      st_symdifference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_symmetricdifference: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_tileenvelope: {
        Args: {
          bounds?: unknown
          margin?: number
          x: number
          y: number
          zoom: number
        }
        Returns: unknown
      }
      st_touches: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_transform:
        | {
            Args: { from_proj: string; geom: unknown; to_proj: string }
            Returns: unknown
          }
        | {
            Args: { from_proj: string; geom: unknown; to_srid: number }
            Returns: unknown
          }
        | { Args: { geom: unknown; to_proj: string }; Returns: unknown }
      st_triangulatepolygon: { Args: { g1: unknown }; Returns: unknown }
      st_union:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
        | {
            Args: { geom1: unknown; geom2: unknown; gridsize: number }
            Returns: unknown
          }
      st_voronoilines: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_voronoipolygons: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_wkbtosql: { Args: { wkb: string }; Returns: unknown }
      st_wkttosql: { Args: { "": string }; Returns: unknown }
      st_wrapx: {
        Args: { geom: unknown; move: number; wrap: number }
        Returns: unknown
      }
      submit_inspection_approval_internal: {
        Args: {
          p_approved_issue_ids: string[]
          p_inspection_id: string
          p_service_decision: string
        }
        Returns: Json
      }
      submit_inspection_size_confirmation: {
        Args: { p_inspection_id: string; p_note: string; p_response: string }
        Returns: Json
      }
      submit_ni_partner_details: {
        Args: {
          p_bfs_number?: string
          p_label_url?: string
          p_order_id: string
        }
        Returns: Json
      }
      submit_public_inspection_approval: {
        Args: { p_approved_issue_ids: string[]; p_inspection_id: string }
        Returns: Json
      }
      submit_public_repair_offer: {
        Args: { p_approved_issue_ids: string[]; p_order_id: string }
        Returns: Json
      }
      take_out_bike: {
        Args: { p_bay: string; p_order_id: string; p_position: number }
        Returns: Json
      }
      timeslip_pay_date: { Args: { d: string }; Returns: string }
      timeslip_set_training: {
        Args: { p_timeslip_id: string; p_trainer_id: string }
        Returns: Json
      }
      timeslip_trained_names: {
        Args: { p_ids: string[] }
        Returns: {
          timeslip_id: string
          trained_name: string
        }[]
      }
      undo_taken_out: { Args: { p_order_id: string }; Returns: boolean }
      undo_taken_out_bike: {
        Args: { p_bay: string; p_order_id: string; p_position: number }
        Returns: Json
      }
      unlinked_invoice_orders: {
        Args: Record<PropertyKey, never>
        Returns: {
          bike_quantity: number
          bike_type: string
          bikes: Json
          created_at: string
          customer_id: string
          customer_name: string
          is_b2b: boolean
          order_id: string
          paid_by_card: boolean
          tracking_number: string
        }[]
      }
      unlinked_invoice_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          earliest_date: string
          latest_date: string
          unlinked_count: number
        }[]
      }
      unload_from_van: { Args: { p_order_id: string }; Returns: Json }
      unlockrows: { Args: { "": string }; Returns: number }
      update_user_profile_for_management: {
        Args: { p_updates: Json; p_user_id: string }
        Returns: {
          account_status:
            | Database["public"]["Enums"]["account_status_type"]
            | null
          accounts_email: string | null
          address_line_1: string | null
          address_line_2: string | null
          annual_leave_days: number
          available_hours: number | null
          city: string | null
          company_name: string | null
          country: string | null
          county: string | null
          created_at: string
          default_vehicle_id: string | null
          depot_id: string | null
          email: string | null
          hourly_rate: number | null
          id: string
          is_active: boolean | null
          is_business: boolean | null
          is_test_account: boolean
          large_bike_rate_code: string | null
          large_bike_rate_from: string | null
          large_bike_rate_price: number | null
          latitude: number | null
          leave_year_start: string
          licence_back_path: string | null
          licence_check_code_path: string | null
          licence_expiry: string | null
          licence_front_path: string | null
          licence_number: string | null
          licence_updated_at: string | null
          longitude: number | null
          name: string | null
          opening_hours: Json | null
          pay_type: string
          per_mile_rate: number | null
          phone: string | null
          postal_code: string | null
          quickbooks_customer_id: string | null
          role: Database["public"]["Enums"]["user_role"]
          shipday_driver_id: string | null
          shipday_driver_name: string | null
          shipday_temp_driver_id: string | null
          shipday_temp_driver_name: string | null
          show_sender_on_label: boolean
          special_rate_code: string | null
          special_rate_price: number | null
          table_preferences: Json | null
          task_notifications_seen_at: string | null
          updated_at: string
          uses_inhouse_app: boolean
          uses_own_van: boolean | null
          van_allowance: number | null
          website: string | null
          workshop_hourly_rate: number | null
        }
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      updategeometrysrid: {
        Args: {
          catalogn_name: string
          column_name: string
          new_srid_in: number
          schema_name: string
          table_name: string
        }
        Returns: string
      }
      van_handover_damage: {
        Args: { p_item: string; p_marks: Json }
        Returns: string
      }
      van_item_history: { Args: { p_item: string }; Returns: Json }
      van_load_set_slots: {
        Args: { p_assignment: string; p_only_unplanned?: boolean; p_plan: Json }
        Returns: boolean
      }
      van_log_off_van_scan: {
        Args: { p_assignment: string; p_ref: string }
        Returns: string
      }
      verify_api_key: { Args: { api_key: string }; Returns: string }
      verify_foam_photo_access: {
        Args: { p_identifier: string; p_postcode: string }
        Returns: Json
      }
      verify_oauth_token: { Args: { access_token: string }; Returns: string }
    }
    Enums: {
      account_status_type: "pending" | "approved" | "rejected" | "suspended"
      bike_build_stage:
        | "awaiting_build"
        | "awaiting_parts"
        | "picking_parts"
        | "in_workshop"
        | "bike_built"
        | "invoiced"
      claim_damage_type: "visible" | "concealed" | "loss" | "missing_parts"
      claim_status:
        | "open"
        | "awaiting_info"
        | "under_review"
        | "offer_made"
        | "settled"
        | "rejected"
        | "closed"
        | "opened"
        | "info_requested"
        | "info_provided"
        | "assessment"
        | "settlement_proposed"
        | "negotiation"
        | "settlement_agreed"
      cs_priority: "low" | "normal" | "high" | "urgent"
      equipment_assignment_kind: "site" | "vehicle" | "person"
      equipment_condition: "new" | "good" | "fair" | "poor" | "unusable"
      equipment_maintenance_result: "pass" | "advisory" | "fail"
      equipment_unit_status:
        | "available"
        | "assigned"
        | "in_repair"
        | "lost"
        | "retired"
      foam_status:
        | "pending_collection"
        | "pending_foaming"
        | "foamed_ready"
        | "delivered_to_ferry"
        | "crossed_to_ni"
        | "delivered_ni"
      leg_availability_status: "active" | "expired" | "awaiting_new_dates"
      order_status:
        | "created"
        | "sender_availability_pending"
        | "sender_availability_confirmed"
        | "receiver_availability_pending"
        | "receiver_availability_confirmed"
        | "pending_approval"
        | "scheduled"
        | "shipped"
        | "delivered"
        | "cancelled"
        | "scheduled_dates_pending"
        | "driver_to_collection"
        | "collected"
        | "driver_to_delivery"
        | "collection_scheduled"
        | "delivery_scheduled"
        | "awaiting_depot"
        | "in_depot_awaiting_boxing"
        | "boxed_awaiting_label"
        | "awaiting_3p_collection"
        | "collected_by_3p"
        | "delivered_by_3p"
        | "delivered_to_ferry"
        | "awaiting_trunk_to_scotland"
        | "in_transit_to_scotland"
        | "at_scotland_depot"
        | "awaiting_trunk_to_depot"
        | "in_transit_to_depot"
      review_action_owner: "employee" | "manager"
      review_action_status: "not_started" | "in_progress" | "complete"
      review_agreement: "agree" | "agree_with_comments" | "disagree"
      review_category: "performance" | "behaviour"
      review_source: "self" | "manager"
      review_stage:
        | "draft"
        | "self_assessment"
        | "manager_assessment"
        | "review_meeting"
        | "objectives"
        | "employee_response"
        | "signed_off"
      review_type:
        | "probation"
        | "monthly"
        | "quarterly"
        | "six_month"
        | "annual"
        | "ad_hoc"
      task_priority: "low" | "normal" | "high" | "urgent"
      task_status: "open" | "in_progress" | "blocked" | "done" | "cancelled"
      user_role:
        | "admin"
        | "b2b_customer"
        | "b2c_customer"
        | "loader"
        | "route_planner"
        | "sales"
        | "driver"
        | "mechanic"
        | "timeslip_admin"
        | "cs_agent"
        | "fleet_manager"
        | "tech"
        | "project_manager"
      vehicle_service_position:
        | "front_left"
        | "front_right"
        | "rear_left"
        | "rear_right"
        | "spare"
        | "front_axle"
        | "rear_axle"
      vehicle_service_type:
        | "oil_filter"
        | "tyre"
        | "brake_pads"
        | "brake_discs"
        | "other"
      vehicle_status:
        | "purchased"
        | "in_prep"
        | "in_use"
        | "sold"
        | "off_road"
        | "in_service"
        | "in_repair"
        | "mot_due"
        | "awaiting_sale"
        | "written_off"
        | "reserved"
        | "in_use_maintenance_required"
      warehouse_item_kind: "bike" | "component"
      warehouse_stock_status: "stored" | "reserved" | "dispatched" | "returned"
    }
    CompositeTypes: {
      geometry_dump: {
        path: number[] | null
        geom: unknown
      }
      valid_detail: {
        valid: boolean | null
        reason: string | null
        location: unknown
      }
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      account_status_type: ["pending", "approved", "rejected", "suspended"],
      bike_build_stage: [
        "awaiting_build",
        "awaiting_parts",
        "picking_parts",
        "in_workshop",
        "bike_built",
        "invoiced",
      ],
      claim_damage_type: ["visible", "concealed", "loss", "missing_parts"],
      claim_status: [
        "open",
        "awaiting_info",
        "under_review",
        "offer_made",
        "settled",
        "rejected",
        "closed",
        "opened",
        "info_requested",
        "info_provided",
        "assessment",
        "settlement_proposed",
        "negotiation",
        "settlement_agreed",
      ],
      cs_priority: ["low", "normal", "high", "urgent"],
      equipment_assignment_kind: ["site", "vehicle", "person"],
      equipment_condition: ["new", "good", "fair", "poor", "unusable"],
      equipment_maintenance_result: ["pass", "advisory", "fail"],
      equipment_unit_status: [
        "available",
        "assigned",
        "in_repair",
        "lost",
        "retired",
      ],
      foam_status: [
        "pending_collection",
        "pending_foaming",
        "foamed_ready",
        "delivered_to_ferry",
        "crossed_to_ni",
        "delivered_ni",
      ],
      leg_availability_status: ["active", "expired", "awaiting_new_dates"],
      order_status: [
        "created",
        "sender_availability_pending",
        "sender_availability_confirmed",
        "receiver_availability_pending",
        "receiver_availability_confirmed",
        "pending_approval",
        "scheduled",
        "shipped",
        "delivered",
        "cancelled",
        "scheduled_dates_pending",
        "driver_to_collection",
        "collected",
        "driver_to_delivery",
        "collection_scheduled",
        "delivery_scheduled",
        "awaiting_depot",
        "in_depot_awaiting_boxing",
        "boxed_awaiting_label",
        "awaiting_3p_collection",
        "collected_by_3p",
        "delivered_by_3p",
        "delivered_to_ferry",
        "awaiting_trunk_to_scotland",
        "in_transit_to_scotland",
        "at_scotland_depot",
        "awaiting_trunk_to_depot",
        "in_transit_to_depot",
      ],
      review_action_owner: ["employee", "manager"],
      review_action_status: ["not_started", "in_progress", "complete"],
      review_agreement: ["agree", "agree_with_comments", "disagree"],
      review_category: ["performance", "behaviour"],
      review_source: ["self", "manager"],
      review_stage: [
        "draft",
        "self_assessment",
        "manager_assessment",
        "review_meeting",
        "objectives",
        "employee_response",
        "signed_off",
      ],
      review_type: [
        "probation",
        "monthly",
        "quarterly",
        "six_month",
        "annual",
        "ad_hoc",
      ],
      task_priority: ["low", "normal", "high", "urgent"],
      task_status: ["open", "in_progress", "blocked", "done", "cancelled"],
      user_role: [
        "admin",
        "b2b_customer",
        "b2c_customer",
        "loader",
        "route_planner",
        "sales",
        "driver",
        "mechanic",
        "timeslip_admin",
        "cs_agent",
        "fleet_manager",
        "tech",
        "project_manager",
      ],
      vehicle_service_position: [
        "front_left",
        "front_right",
        "rear_left",
        "rear_right",
        "spare",
        "front_axle",
        "rear_axle",
      ],
      vehicle_service_type: [
        "oil_filter",
        "tyre",
        "brake_pads",
        "brake_discs",
        "other",
      ],
      vehicle_status: [
        "purchased",
        "in_prep",
        "in_use",
        "sold",
        "off_road",
        "in_service",
        "in_repair",
        "mot_due",
        "awaiting_sale",
        "written_off",
        "reserved",
        "in_use_maintenance_required",
      ],
      warehouse_item_kind: ["bike", "component"],
      warehouse_stock_status: ["stored", "reserved", "dispatched", "returned"],
    },
  },
} as const
