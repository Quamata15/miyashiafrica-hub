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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      academy_progress: {
        Row: {
          lesson: string
          passed: boolean
          passed_at: string
          score: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          lesson: string
          passed: boolean
          passed_at?: string
          score: number
          user_id: string
        }
        Update: {
          lesson?: string
          passed?: boolean
          passed_at?: string
          score?: number
          user_id?: string
        }
        Relationships: []
      }
      addresses: {
        Row: {
          city: string
          country: string
          created_at: string
          details: string | null
          district: string | null
          id: string
          is_default: boolean
          label: string
          landmark: string | null
          lat: number | null
          lng: number | null
          phone: string | null
          recipient_name: string | null
          user_id: string
          format_address: string | null
        }
        ComputedFields: "format_address"
        Insert: {
          city: string
          country?: string
          created_at?: string
          details?: string | null
          district?: string | null
          id?: string
          is_default?: boolean
          label?: string
          landmark?: string | null
          lat?: number | null
          lng?: number | null
          phone?: string | null
          recipient_name?: string | null
          user_id: string
        }
        Update: {
          city?: string
          country?: string
          created_at?: string
          details?: string | null
          district?: string | null
          id?: string
          is_default?: boolean
          label?: string
          landmark?: string | null
          lat?: number | null
          lng?: number | null
          phone?: string | null
          recipient_name?: string | null
          user_id?: string
        }
        Relationships: []
      }
      admin_approvals: {
        Row: {
          action: string
          amount: number | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          error: string | null
          id: string
          note: string | null
          payload: NonNullable<Json>
          reason: string | null
          requested_by: string
          status: string
        }
        ComputedFields: never
        Insert: {
          action: string
          amount?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          error?: string | null
          id?: string
          note?: string | null
          payload: NonNullable<Json>
          reason?: string | null
          requested_by: string
          status?: string
        }
        Update: {
          action?: string
          amount?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          error?: string | null
          id?: string
          note?: string | null
          payload?: NonNullable<Json>
          reason?: string | null
          requested_by?: string
          status?: string
        }
        Relationships: []
      }
      admin_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          actor_ref: string | null
          after: Json | null
          before: Json | null
          created_at: string
          hash: string | null
          id: number
          prev_hash: string | null
          target_id: string | null
          target_table: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_ref?: string | null
          after?: Json | null
          before?: Json | null
          created_at?: string
          hash?: string | null
          id?: never
          prev_hash?: string | null
          target_id?: string | null
          target_table: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_ref?: string | null
          after?: Json | null
          before?: Json | null
          created_at?: string
          hash?: string | null
          id?: never
          prev_hash?: string | null
          target_id?: string | null
          target_table?: string
        }
        Relationships: []
      }
      ai_usage: {
        Row: {
          action: string
          created_at: string
          id: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: never
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          id?: never
          user_id?: string | null
        }
        Relationships: []
      }
      ambassador_bonuses: {
        Row: {
          amount: number
          created_at: string
          id: string
          kind: string
          referred_id: string
          referrer_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          kind: string
          referred_id: string
          referrer_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          kind?: string
          referred_id?: string
          referrer_id?: string
        }
        Relationships: []
      }
      analytics_events: {
        Row: {
          created_at: string
          event_category: string | null
          event_label: string | null
          event_name: string
          event_value: number | null
          id: string
          metadata: Json | null
          page_url: string | null
          referrer: string | null
          session_id: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_category?: string | null
          event_label?: string | null
          event_name: string
          event_value?: number | null
          id?: string
          metadata?: Json | null
          page_url?: string | null
          referrer?: string | null
          session_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          event_category?: string | null
          event_label?: string | null
          event_name?: string
          event_value?: number | null
          id?: string
          metadata?: Json | null
          page_url?: string | null
          referrer?: string | null
          session_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      application_events: {
        Row: {
          actor_id: string | null
          application_id: string
          body: string | null
          created_at: string
          from_stage: string | null
          id: number
          internal: boolean
          kind: string
          to_stage: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          application_id: string
          body?: string | null
          created_at?: string
          from_stage?: string | null
          id?: never
          internal?: boolean
          kind: string
          to_stage?: string | null
        }
        Update: {
          actor_id?: string | null
          application_id?: string
          body?: string | null
          created_at?: string
          from_stage?: string | null
          id?: never
          internal?: boolean
          kind?: string
          to_stage?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "application_events_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      applications: {
        Row: {
          ai_summary: Json | null
          answers: NonNullable<Json>
          available_from: string | null
          cover_letter: string | null
          created_at: string
          cv_path: string | null
          expected_salary: number | null
          freelance_id: string
          id: string
          job_id: string
          knocked_out: boolean
          match_breakdown: NonNullable<Json>
          match_score: number | null
          proposed_rate: number | null
          rating: number | null
          reject_reason: string | null
          stage: string
          stage_changed_at: string
          status: string | null
          tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_summary?: Json | null
          answers?: NonNullable<Json>
          available_from?: string | null
          cover_letter?: string | null
          created_at?: string
          cv_path?: string | null
          expected_salary?: number | null
          freelance_id: string
          id?: string
          job_id: string
          knocked_out?: boolean
          match_breakdown?: NonNullable<Json>
          match_score?: number | null
          proposed_rate?: number | null
          rating?: number | null
          reject_reason?: string | null
          stage?: string
          stage_changed_at?: string
          status?: string | null
          tags?: string[]
          updated_at?: string
        }
        Update: {
          ai_summary?: Json | null
          answers?: NonNullable<Json>
          available_from?: string | null
          cover_letter?: string | null
          created_at?: string
          cv_path?: string | null
          expected_salary?: number | null
          freelance_id?: string
          id?: string
          job_id?: string
          knocked_out?: boolean
          match_breakdown?: NonNullable<Json>
          match_score?: number | null
          proposed_rate?: number | null
          rating?: number | null
          reject_reason?: string | null
          stage?: string
          stage_changed_at?: string
          status?: string | null
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "applications_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_usage: {
        Row: {
          month: string
          owner_id: string
          replies: number
        }
        ComputedFields: never
        Insert: {
          month: string
          owner_id: string
          replies?: number
        }
        Update: {
          month?: string
          owner_id?: string
          replies?: number
        }
        Relationships: []
      }
      backup_drills: {
        Row: {
          backup_id: string | null
          detail: NonNullable<Json>
          id: string
          ok: boolean
          run_at: string
        }
        ComputedFields: never
        Insert: {
          backup_id?: string | null
          detail?: NonNullable<Json>
          id?: string
          ok: boolean
          run_at?: string
        }
        Update: {
          backup_id?: string | null
          detail?: NonNullable<Json>
          id?: string
          ok?: boolean
          run_at?: string
        }
        Relationships: []
      }
      backup_runs: {
        Row: {
          error: string | null
          finished_at: string | null
          id: string
          path: string | null
          row_counts: Json | null
          size_bytes: number | null
          started_at: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          finished_at?: string | null
          id?: string
          path?: string | null
          row_counts?: Json | null
          size_bytes?: number | null
          started_at?: string
          verified?: boolean
        }
        Update: {
          error?: string | null
          finished_at?: string | null
          id?: string
          path?: string | null
          row_counts?: Json | null
          size_bytes?: number | null
          started_at?: string
          verified?: boolean
        }
        Relationships: []
      }
      banned_keywords: {
        Row: {
          keyword: string
          reason: string
          severity: string
        }
        ComputedFields: never
        Insert: {
          keyword: string
          reason: string
          severity: string
        }
        Update: {
          keyword?: string
          reason?: string
          severity?: string
        }
        Relationships: []
      }
      bill_payments: {
        Row: {
          account_ref: string
          amount: number
          created_at: string
          failure_reason: string | null
          fee: number
          id: string
          processed_at: string | null
          processed_by: string | null
          provider_id: number
          receipt_ref: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_ref: string
          amount: number
          created_at?: string
          failure_reason?: string | null
          fee?: number
          id?: string
          processed_at?: string | null
          processed_by?: string | null
          provider_id: number
          receipt_ref?: string | null
          status?: string
          user_id: string
        }
        Update: {
          account_ref?: string
          amount?: number
          created_at?: string
          failure_reason?: string | null
          fee?: number
          id?: string
          processed_at?: string | null
          processed_by?: string | null
          provider_id?: number
          receipt_ref?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bill_payments_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "bill_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_providers: {
        Row: {
          category: string
          country: string
          id: number
          is_active: boolean
          max_amount: number
          min_amount: number
          name: string
          note: string | null
          ref_label: string
        }
        ComputedFields: never
        Insert: {
          category: string
          country: string
          id?: number
          is_active?: boolean
          max_amount?: number
          min_amount?: number
          name: string
          note?: string | null
          ref_label?: string
        }
        Update: {
          category?: string
          country?: string
          id?: number
          is_active?: boolean
          max_amount?: number
          min_amount?: number
          name?: string
          note?: string | null
          ref_label?: string
        }
        Relationships: []
      }
      bookings: {
        Row: {
          client_id: string
          created_at: string
          ends_at: string
          id: string
          kind: string
          notes: string | null
          order_id: string | null
          provider_id: string
          service_id: string
          starts_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          ends_at: string
          id?: string
          kind?: string
          notes?: string | null
          order_id?: string | null
          provider_id: string
          service_id: string
          starts_at: string
          status?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          ends_at?: string
          id?: string
          kind?: string
          notes?: string | null
          order_id?: string | null
          provider_id?: string
          service_id?: string
          starts_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      boost_metrics: {
        Row: {
          boost_id: string
          campaign_id: string | null
          clicks: number
          conversions: number
          created_at: string
          date: string
          id: string
          revenue_generated: number
          views: number
        }
        ComputedFields: never
        Insert: {
          boost_id: string
          campaign_id?: string | null
          clicks?: number
          conversions?: number
          created_at?: string
          date?: string
          id?: string
          revenue_generated?: number
          views?: number
        }
        Update: {
          boost_id?: string
          campaign_id?: string | null
          clicks?: number
          conversions?: number
          created_at?: string
          date?: string
          id?: string
          revenue_generated?: number
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "boost_metrics_boost_id_fkey"
            columns: ["boost_id"]
            isOneToOne: false
            referencedRelation: "boosts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boost_metrics_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      boosts: {
        Row: {
          boost_type: string
          campaign_id: string | null
          created_at: string
          creative_type: string | null
          creative_url: string | null
          description: string | null
          expires_at: string
          id: string
          is_active: boolean | null
          period: string
          price_paid: number
          starts_at: string
          target_id: string | null
          target_name: string | null
          user_id: string
          zone_radius_km: number
        }
        ComputedFields: never
        Insert: {
          boost_type: string
          campaign_id?: string | null
          created_at?: string
          creative_type?: string | null
          creative_url?: string | null
          description?: string | null
          expires_at: string
          id?: string
          is_active?: boolean | null
          period: string
          price_paid: number
          starts_at?: string
          target_id?: string | null
          target_name?: string | null
          user_id: string
          zone_radius_km?: number
        }
        Update: {
          boost_type?: string
          campaign_id?: string | null
          created_at?: string
          creative_type?: string | null
          creative_url?: string | null
          description?: string | null
          expires_at?: string
          id?: string
          is_active?: boolean | null
          period?: string
          price_paid?: number
          starts_at?: string
          target_id?: string | null
          target_name?: string | null
          user_id?: string
          zone_radius_km?: number
        }
        Relationships: [
          {
            foreignKeyName: "boosts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      brand_profiles: {
        Row: {
          accent_color: string
          address: string | null
          display_name: string | null
          doc_footer: string | null
          font: string
          legal_ids: string | null
          logo_url: string | null
          primary_color: string
          quote_terms: string | null
          signature_url: string | null
          tagline: string | null
          template: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accent_color?: string
          address?: string | null
          display_name?: string | null
          doc_footer?: string | null
          font?: string
          legal_ids?: string | null
          logo_url?: string | null
          primary_color?: string
          quote_terms?: string | null
          signature_url?: string | null
          tagline?: string | null
          template?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          accent_color?: string
          address?: string | null
          display_name?: string | null
          doc_footer?: string | null
          font?: string
          legal_ids?: string | null
          logo_url?: string | null
          primary_color?: string
          quote_terms?: string | null
          signature_url?: string | null
          tagline?: string | null
          template?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      campaigns: {
        Row: {
          boosts_count: number | null
          budget_spent: number
          budget_total: number
          created_at: string
          description: string | null
          end_date: string | null
          id: string
          name: string
          objective: string | null
          start_date: string | null
          status: string
          target_audience: Json | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          boosts_count?: number | null
          budget_spent?: number
          budget_total?: number
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          name: string
          objective?: string | null
          start_date?: string | null
          status?: string
          target_audience?: Json | null
          updated_at?: string
          user_id: string
        }
        Update: {
          boosts_count?: number | null
          budget_spent?: number
          budget_total?: number
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          name?: string
          objective?: string | null
          start_date?: string | null
          status?: string
          target_audience?: Json | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      cart_items: {
        Row: {
          created_at: string
          id: string
          product_id: string | null
          quantity: number
          service_id: string | null
          updated_at: string
          user_id: string
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_id?: string | null
          quantity?: number
          service_id?: string | null
          updated_at?: string
          user_id: string
          variant_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string | null
          quantity?: number
          service_id?: string | null
          updated_at?: string
          user_id?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cart_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cart_items_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cart_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          icon: string | null
          id: string
          name: string
          slug: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          icon?: string | null
          id?: string
          name: string
          slug: string
          type: string
        }
        Update: {
          created_at?: string
          icon?: string | null
          id?: string
          name?: string
          slug?: string
          type?: string
        }
        Relationships: []
      }
      challenge_claims: {
        Row: {
          challenge: string
          claimed_at: string
          points: number
          user_id: string
          week: string
        }
        ComputedFields: never
        Insert: {
          challenge: string
          claimed_at?: string
          points: number
          user_id: string
          week: string
        }
        Update: {
          challenge?: string
          claimed_at?: string
          points?: number
          user_id?: string
          week?: string
        }
        Relationships: []
      }
      client_errors: {
        Row: {
          created_at: string
          id: number
          message: string
          release: string | null
          session_id: string | null
          stack: string | null
          url: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          message: string
          release?: string | null
          session_id?: string | null
          stack?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: never
          message?: string
          release?: string | null
          session_id?: string | null
          stack?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      commission_by_trade: {
        Row: {
          business_type: string
          rate: number
          tier: string
        }
        ComputedFields: never
        Insert: {
          business_type: string
          rate: number
          tier: string
        }
        Update: {
          business_type?: string
          rate?: number
          tier?: string
        }
        Relationships: []
      }
      commission_rules: {
        Row: {
          key: string
          label: string
          max_rate: number
          min_rate: number
          rate: number
        }
        ComputedFields: never
        Insert: {
          key: string
          label: string
          max_rate: number
          min_rate: number
          rate: number
        }
        Update: {
          key?: string
          label?: string
          max_rate?: number
          min_rate?: number
          rate?: number
        }
        Relationships: []
      }
      companies: {
        Row: {
          city: string | null
          created_at: string
          credit_limit: number
          id: string
          name: string
          owner_id: string
          review_note: string | null
          status: string
          tax_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          created_at?: string
          credit_limit?: number
          id?: string
          name: string
          owner_id: string
          review_note?: string | null
          status?: string
          tax_id?: string | null
          updated_at?: string
        }
        Update: {
          city?: string | null
          created_at?: string
          credit_limit?: number
          id?: string
          name?: string
          owner_id?: string
          review_note?: string | null
          status?: string
          tax_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      company_charges: {
        Row: {
          amount: number
          company_id: string
          created_at: string
          description: string
          id: string
          invoice_id: string
          trip_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          company_id: string
          created_at?: string
          description: string
          id?: string
          invoice_id: string
          trip_id?: string | null
          user_id?: string | null
        }
        Update: {
          amount?: number
          company_id?: string
          created_at?: string
          description?: string
          id?: string
          invoice_id?: string
          trip_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_charges_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_charges_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "company_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_charges_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "mobility_trips"
            referencedColumns: ["id"]
          },
        ]
      }
      company_invites: {
        Row: {
          company_id: string
          created_at: string
          created_by: string
          expires_at: string
          role: string
          token: string
          used_at: string | null
          used_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by: string
          expires_at: string
          role?: string
          token: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string
          expires_at?: string
          role?: string
          token?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_invites_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_invoices: {
        Row: {
          amount: number
          company_id: string
          created_at: string
          due_at: string | null
          id: string
          issued_at: string | null
          number: string
          paid_at: string | null
          paid_by: string | null
          period: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          company_id: string
          created_at?: string
          due_at?: string | null
          id?: string
          issued_at?: string | null
          number?: string
          paid_at?: string | null
          paid_by?: string | null
          period: string
          status?: string
        }
        Update: {
          amount?: number
          company_id?: string
          created_at?: string
          due_at?: string | null
          id?: string
          issued_at?: string | null
          number?: string
          paid_at?: string | null
          paid_by?: string | null
          period?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_invoices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_members: {
        Row: {
          active: boolean
          company_id: string
          created_at: string
          monthly_cap: number | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          company_id: string
          created_at?: string
          monthly_cap?: number | null
          role?: string
          user_id: string
        }
        Update: {
          active?: boolean
          company_id?: string
          created_at?: string
          monthly_cap?: number | null
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_members_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_records: {
        Row: {
          country: string | null
          created_at: string
          details: NonNullable<Json>
          granted: boolean
          id: number
          kind: string
          user_id: string
          version: string
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          details?: NonNullable<Json>
          granted: boolean
          id?: never
          kind: string
          user_id: string
          version: string
        }
        Update: {
          country?: string | null
          created_at?: string
          details?: NonNullable<Json>
          granted?: boolean
          id?: never
          kind?: string
          user_id?: string
          version?: string
        }
        Relationships: []
      }
      contact_violations: {
        Row: {
          created_at: string
          excerpt: string | null
          id: string
          source: string
          target_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          excerpt?: string | null
          id?: string
          source: string
          target_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          excerpt?: string | null
          id?: string
          source?: string
          target_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      conversations: {
        Row: {
          assistant_paused_until: string | null
          created_at: string
          id: string
          last_message_at: string | null
          participant_1: string
          participant_2: string
        }
        ComputedFields: never
        Insert: {
          assistant_paused_until?: string | null
          created_at?: string
          id?: string
          last_message_at?: string | null
          participant_1: string
          participant_2: string
        }
        Update: {
          assistant_paused_until?: string | null
          created_at?: string
          id?: string
          last_message_at?: string | null
          participant_1?: string
          participant_2?: string
        }
        Relationships: []
      }
      currencies: {
        Row: {
          code: string
          countries: string[]
          decimals: number
          is_pegged: boolean
          name: string
          symbol: string
          updated_at: string
          xof_per_unit: number
        }
        ComputedFields: never
        Insert: {
          code: string
          countries?: string[]
          decimals?: number
          is_pegged?: boolean
          name: string
          symbol: string
          updated_at?: string
          xof_per_unit: number
        }
        Update: {
          code?: string
          countries?: string[]
          decimals?: number
          is_pegged?: boolean
          name?: string
          symbol?: string
          updated_at?: string
          xof_per_unit?: number
        }
        Relationships: []
      }
      customs_rules: {
        Row: {
          apply_vat: boolean
          duty_rate: number
          fixed_fee: number
          from_zone: string
          id: string
          note: string | null
          priority: number
          to_country: string
        }
        ComputedFields: never
        Insert: {
          apply_vat?: boolean
          duty_rate?: number
          fixed_fee?: number
          from_zone: string
          id?: string
          note?: string | null
          priority?: number
          to_country: string
        }
        Update: {
          apply_vat?: boolean
          duty_rate?: number
          fixed_fee?: number
          from_zone?: string
          id?: string
          note?: string | null
          priority?: number
          to_country?: string
        }
        Relationships: []
      }
      data_incidents: {
        Row: {
          authority_notified_at: string | null
          countries: string | null
          created_at: string
          created_by: string | null
          data_categories: string | null
          description: string | null
          detected_at: string
          id: string
          measures: string | null
          severity: string
          status: string
          title: string
          users_affected: number | null
          users_notified_at: string | null
        }
        ComputedFields: never
        Insert: {
          authority_notified_at?: string | null
          countries?: string | null
          created_at?: string
          created_by?: string | null
          data_categories?: string | null
          description?: string | null
          detected_at?: string
          id?: string
          measures?: string | null
          severity?: string
          status?: string
          title: string
          users_affected?: number | null
          users_notified_at?: string | null
        }
        Update: {
          authority_notified_at?: string | null
          countries?: string | null
          created_at?: string
          created_by?: string | null
          data_categories?: string | null
          description?: string | null
          detected_at?: string
          id?: string
          measures?: string | null
          severity?: string
          status?: string
          title?: string
          users_affected?: number | null
          users_notified_at?: string | null
        }
        Relationships: []
      }
      data_requests: {
        Row: {
          closed_at: string | null
          created_at: string
          due_at: string
          handled_by: string | null
          id: string
          kind: string
          message: string | null
          response: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          created_at?: string
          due_at?: string
          handled_by?: string | null
          id?: string
          kind: string
          message?: string | null
          response?: string | null
          status?: string
          user_id: string
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          due_at?: string
          handled_by?: string | null
          id?: string
          kind?: string
          message?: string | null
          response?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      delivery_events: {
        Row: {
          created_at: string
          created_by: string | null
          delivery_id: string
          id: string
          kind: string
          lat: number | null
          lng: number | null
          minutes: number | null
          note: string | null
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          delivery_id: string
          id?: string
          kind: string
          lat?: number | null
          lng?: number | null
          minutes?: number | null
          note?: string | null
          reason?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          delivery_id?: string
          id?: string
          kind?: string
          lat?: number | null
          lng?: number | null
          minutes?: number | null
          note?: string | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_events_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "delivery_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_requests: {
        Row: {
          accepted_at: string | null
          app_to_collect: number
          base_price: number
          buyer_id: string
          cancelled_at: string | null
          cash_to_collect: number
          commission: number
          created_at: string
          declined_reason: string | null
          delivered_at: string | null
          delivery_address: string | null
          delivery_location: Json | null
          distance_km: number
          driver_id: string | null
          driver_lat: number | null
          driver_lng: number | null
          driver_seen_at: string | null
          due_at: string | null
          fee_held: boolean
          handed_over_at: string | null
          handed_over_by: string | null
          handover_method: string | null
          id: string
          km_travelled: number
          night_surcharge: boolean | null
          order_id: string | null
          parcel_id: string | null
          picked_up_at: string | null
          pickup_address: string | null
          pickup_cash: number
          pickup_location: Json | null
          proof_code_verified: boolean
          proof_location: Json | null
          proof_photo_path: string | null
          proof_recipient_name: string | null
          proof_signature_path: string | null
          route_id: string | null
          route_position: number | null
          seller_id: string
          status: string
          surcharge_amount: number | null
          total_delivery_price: number
          updated_at: string
          vehicle_type: string | null
          delivery_ref: string | null
        }
        ComputedFields: "delivery_ref"
        Insert: {
          accepted_at?: string | null
          app_to_collect?: number
          base_price?: number
          buyer_id: string
          cancelled_at?: string | null
          cash_to_collect?: number
          commission?: number
          created_at?: string
          declined_reason?: string | null
          delivered_at?: string | null
          delivery_address?: string | null
          delivery_location?: Json | null
          distance_km?: number
          driver_id?: string | null
          driver_lat?: number | null
          driver_lng?: number | null
          driver_seen_at?: string | null
          due_at?: string | null
          fee_held?: boolean
          handed_over_at?: string | null
          handed_over_by?: string | null
          handover_method?: string | null
          id?: string
          km_travelled?: number
          night_surcharge?: boolean | null
          order_id?: string | null
          parcel_id?: string | null
          picked_up_at?: string | null
          pickup_address?: string | null
          pickup_cash?: number
          pickup_location?: Json | null
          proof_code_verified?: boolean
          proof_location?: Json | null
          proof_photo_path?: string | null
          proof_recipient_name?: string | null
          proof_signature_path?: string | null
          route_id?: string | null
          route_position?: number | null
          seller_id: string
          status?: string
          surcharge_amount?: number | null
          total_delivery_price?: number
          updated_at?: string
          vehicle_type?: string | null
        }
        Update: {
          accepted_at?: string | null
          app_to_collect?: number
          base_price?: number
          buyer_id?: string
          cancelled_at?: string | null
          cash_to_collect?: number
          commission?: number
          created_at?: string
          declined_reason?: string | null
          delivered_at?: string | null
          delivery_address?: string | null
          delivery_location?: Json | null
          distance_km?: number
          driver_id?: string | null
          driver_lat?: number | null
          driver_lng?: number | null
          driver_seen_at?: string | null
          due_at?: string | null
          fee_held?: boolean
          handed_over_at?: string | null
          handed_over_by?: string | null
          handover_method?: string | null
          id?: string
          km_travelled?: number
          night_surcharge?: boolean | null
          order_id?: string | null
          parcel_id?: string | null
          picked_up_at?: string | null
          pickup_address?: string | null
          pickup_cash?: number
          pickup_location?: Json | null
          proof_code_verified?: boolean
          proof_location?: Json | null
          proof_photo_path?: string | null
          proof_recipient_name?: string | null
          proof_signature_path?: string | null
          route_id?: string | null
          route_position?: number | null
          seller_id?: string
          status?: string
          surcharge_amount?: number | null
          total_delivery_price?: number
          updated_at?: string
          vehicle_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_requests_parcel_id_fkey"
            columns: ["parcel_id"]
            isOneToOne: false
            referencedRelation: "parcels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_requests_route_fk"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "delivery_routes"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_routes: {
        Row: {
          created_at: string
          driver_id: string
          id: string
          status: string
          total_km: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          driver_id: string
          id?: string
          status?: string
          total_km?: number | null
        }
        Update: {
          created_at?: string
          driver_id?: string
          id?: string
          status?: string
          total_km?: number | null
        }
        Relationships: []
      }
      delivery_tariffs: {
        Row: {
          label: string
          max_kg: number
          max_length_cm: number
          max_liters: number
          max_per_km: number
          max_platform_per_km: number
          per_km: number
          platform_per_km: number
          sort: number
          updated_at: string
          vehicle: string
        }
        ComputedFields: never
        Insert: {
          label: string
          max_kg: number
          max_length_cm: number
          max_liters: number
          max_per_km: number
          max_platform_per_km: number
          per_km: number
          platform_per_km: number
          sort?: number
          updated_at?: string
          vehicle: string
        }
        Update: {
          label?: string
          max_kg?: number
          max_length_cm?: number
          max_liters?: number
          max_per_km?: number
          max_platform_per_km?: number
          per_km?: number
          platform_per_km?: number
          sort?: number
          updated_at?: string
          vehicle?: string
        }
        Relationships: []
      }
      delivery_zones: {
        Row: {
          base_fee: number
          city: string
          country: string
          created_at: string
          district: string | null
          eta_hours: number
          id: string
          is_active: boolean
        }
        ComputedFields: never
        Insert: {
          base_fee: number
          city: string
          country: string
          created_at?: string
          district?: string | null
          eta_hours?: number
          id?: string
          is_active?: boolean
        }
        Update: {
          base_fee?: number
          city?: string
          country?: string
          created_at?: string
          district?: string | null
          eta_hours?: number
          id?: string
          is_active?: boolean
        }
        Relationships: []
      }
      device_fingerprints: {
        Row: {
          first_seen: string
          fp_hash: string
          last_seen: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          first_seen?: string
          fp_hash: string
          last_seen?: string
          user_id: string
        }
        Update: {
          first_seen?: string
          fp_hash?: string
          last_seen?: string
          user_id?: string
        }
        Relationships: []
      }
      dispute_alerts: {
        Row: {
          alerted_at: string
          ref_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          alerted_at?: string
          ref_id: string
          source: string
        }
        Update: {
          alerted_at?: string
          ref_id?: string
          source?: string
        }
        Relationships: []
      }
      dispute_events: {
        Row: {
          attachment_name: string | null
          attachment_url: string | null
          content: string | null
          created_at: string
          dispute_id: string
          event_type: string
          id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          attachment_name?: string | null
          attachment_url?: string | null
          content?: string | null
          created_at?: string
          dispute_id: string
          event_type?: string
          id?: string
          user_id?: string | null
        }
        Update: {
          attachment_name?: string | null
          attachment_url?: string | null
          content?: string | null
          created_at?: string
          dispute_id?: string
          event_type?: string
          id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dispute_events_dispute_id_fkey"
            columns: ["dispute_id"]
            isOneToOne: false
            referencedRelation: "disputes"
            referencedColumns: ["id"]
          },
        ]
      }
      disputes: {
        Row: {
          admin_notes: string | null
          against_user: string
          created_at: string
          description: string | null
          id: string
          opened_by: string
          order_id: string | null
          reason: string
          refund_amount: number | null
          resolution: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          against_user: string
          created_at?: string
          description?: string | null
          id?: string
          opened_by: string
          order_id?: string | null
          reason: string
          refund_amount?: number | null
          resolution?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          against_user?: string
          created_at?: string
          description?: string | null
          id?: string
          opened_by?: string
          order_id?: string | null
          reason?: string
          refund_amount?: number | null
          resolution?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disputes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_contracts: {
        Row: {
          badge_generated_at: string | null
          badge_number: string | null
          confidentiality_commitment: boolean
          contract_version: string
          honesty_commitment: boolean
          id: string
          ip_address: string | null
          kyc_verified: boolean
          loyalty_commitment: boolean
          no_contact_on_packages: boolean
          oath_accepted: boolean
          signed_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          badge_generated_at?: string | null
          badge_number?: string | null
          confidentiality_commitment?: boolean
          contract_version?: string
          honesty_commitment?: boolean
          id?: string
          ip_address?: string | null
          kyc_verified?: boolean
          loyalty_commitment?: boolean
          no_contact_on_packages?: boolean
          oath_accepted?: boolean
          signed_at?: string
          user_id: string
        }
        Update: {
          badge_generated_at?: string | null
          badge_number?: string | null
          confidentiality_commitment?: boolean
          contract_version?: string
          honesty_commitment?: boolean
          id?: string
          ip_address?: string | null
          kyc_verified?: boolean
          loyalty_commitment?: boolean
          no_contact_on_packages?: boolean
          oath_accepted?: boolean
          signed_at?: string
          user_id?: string
        }
        Relationships: []
      }
      driver_profiles: {
        Row: {
          agent_code: string | null
          average_rating: number | null
          badge: string | null
          commission_balance: number | null
          created_at: string
          id: string
          is_available: boolean | null
          license_number: string | null
          loyalty_points: number | null
          photo_url: string | null
          total_deliveries: number | null
          updated_at: string
          user_id: string
          vehicle_type: string
          zone: string
        }
        ComputedFields: never
        Insert: {
          agent_code?: string | null
          average_rating?: number | null
          badge?: string | null
          commission_balance?: number | null
          created_at?: string
          id?: string
          is_available?: boolean | null
          license_number?: string | null
          loyalty_points?: number | null
          photo_url?: string | null
          total_deliveries?: number | null
          updated_at?: string
          user_id: string
          vehicle_type?: string
          zone?: string
        }
        Update: {
          agent_code?: string | null
          average_rating?: number | null
          badge?: string | null
          commission_balance?: number | null
          created_at?: string
          id?: string
          is_available?: boolean | null
          license_number?: string | null
          loyalty_points?: number | null
          photo_url?: string | null
          total_deliveries?: number | null
          updated_at?: string
          user_id?: string
          vehicle_type?: string
          zone?: string
        }
        Relationships: []
      }
      driver_ratings: {
        Row: {
          comment: string | null
          created_at: string
          delivery_id: string
          delivery_time: number
          driver_id: string
          id: string
          overall_score: number | null
          politeness: number
          product_condition: number
          rated_by: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          delivery_id: string
          delivery_time: number
          driver_id: string
          id?: string
          overall_score?: never
          politeness: number
          product_condition: number
          rated_by: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          delivery_id?: string
          delivery_time?: number
          driver_id?: string
          id?: string
          overall_score?: never
          politeness?: number
          product_condition?: number
          rated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_ratings_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "delivery_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      employer_profiles: {
        Row: {
          about: string | null
          city: string | null
          company_name: string
          country: string | null
          created_at: string
          logo_url: string | null
          sector: string | null
          size: string | null
          updated_at: string
          user_id: string
          verified: boolean
          website: string | null
        }
        ComputedFields: never
        Insert: {
          about?: string | null
          city?: string | null
          company_name: string
          country?: string | null
          created_at?: string
          logo_url?: string | null
          sector?: string | null
          size?: string | null
          updated_at?: string
          user_id: string
          verified?: boolean
          website?: string | null
        }
        Update: {
          about?: string | null
          city?: string | null
          company_name?: string
          country?: string | null
          created_at?: string
          logo_url?: string | null
          sector?: string | null
          size?: string | null
          updated_at?: string
          user_id?: string
          verified?: boolean
          website?: string | null
        }
        Relationships: []
      }
      escrow_transactions: {
        Row: {
          created_at: string
          delivery_id: string | null
          driver_amount: number | null
          id: string
          order_id: string | null
          payer_id: string
          platform_commission: number | null
          released_at: string | null
          seller_amount: number | null
          status: string
          total_amount: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivery_id?: string | null
          driver_amount?: number | null
          id?: string
          order_id?: string | null
          payer_id: string
          platform_commission?: number | null
          released_at?: string | null
          seller_amount?: number | null
          status?: string
          total_amount: number
        }
        Update: {
          created_at?: string
          delivery_id?: string | null
          driver_amount?: number | null
          id?: string
          order_id?: string | null
          payer_id?: string
          platform_commission?: number | null
          released_at?: string | null
          seller_amount?: number | null
          status?: string
          total_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "escrow_transactions_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "delivery_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escrow_transactions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      experiment_events: {
        Row: {
          created_at: string
          event: string
          experiment: string
          id: number
          session: string
          variant: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event: string
          experiment: string
          id?: never
          session: string
          variant: string
        }
        Update: {
          created_at?: string
          event?: string
          experiment?: string
          id?: never
          session?: string
          variant?: string
        }
        Relationships: [
          {
            foreignKeyName: "experiment_events_experiment_fkey"
            columns: ["experiment"]
            isOneToOne: false
            referencedRelation: "experiments"
            referencedColumns: ["key"]
          },
        ]
      }
      experiments: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          key: string
          variants: string[]
          weights: number[]
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          key: string
          variants: string[]
          weights: number[]
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          key?: string
          variants?: string[]
          weights?: number[]
        }
        Relationships: []
      }
      faq_items: {
        Row: {
          answer: string
          category: string
          created_at: string
          id: string
          is_active: boolean | null
          question: string
          sort_order: number | null
        }
        ComputedFields: never
        Insert: {
          answer: string
          category: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          question: string
          sort_order?: number | null
        }
        Update: {
          answer?: string
          category?: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          question?: string
          sort_order?: number | null
        }
        Relationships: []
      }
      favorites: {
        Row: {
          created_at: string
          id: string
          product_id: string | null
          service_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_id?: string | null
          service_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string | null
          service_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorites_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favorites_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_flags: {
        Row: {
          description: string
          enabled: boolean
          key: string
          rollout_percent: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          description: string
          enabled?: boolean
          key: string
          rollout_percent?: number
          updated_at?: string
        }
        Update: {
          description?: string
          enabled?: boolean
          key?: string
          rollout_percent?: number
          updated_at?: string
        }
        Relationships: []
      }
      fedapay_transactions: {
        Row: {
          amount: number
          checkout_id: string | null
          created_at: string
          credited_at: string | null
          currency: string
          fedapay_id: number | null
          id: string
          mode: string | null
          return_path: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          checkout_id?: string | null
          created_at?: string
          credited_at?: string | null
          currency?: string
          fedapay_id?: number | null
          id?: string
          mode?: string | null
          return_path?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          checkout_id?: string | null
          created_at?: string
          credited_at?: string | null
          currency?: string
          fedapay_id?: number | null
          id?: string
          mode?: string | null
          return_path?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fedapay_transactions_checkout_id_fkey"
            columns: ["checkout_id"]
            isOneToOne: false
            referencedRelation: "pending_checkouts"
            referencedColumns: ["id"]
          },
        ]
      }
      field_agents: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          motivation: string | null
          status: string
          user_id: string
          zone: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          motivation?: string | null
          status?: string
          user_id: string
          zone: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          motivation?: string | null
          status?: string
          user_id?: string
          zone?: string
        }
        Relationships: []
      }
      follows: {
        Row: {
          created_at: string
          followed_id: string
          follower_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          followed_id: string
          follower_id: string
          id?: string
        }
        Update: {
          created_at?: string
          followed_id?: string
          follower_id?: string
          id?: string
        }
        Relationships: []
      }
      food_categories: {
        Row: {
          id: string
          name: string
          place_id: string
          position: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          place_id: string
          position?: number
        }
        Update: {
          id?: string
          name?: string
          place_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "food_categories_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
        ]
      }
      food_catering: {
        Row: {
          budget: number | null
          commission: number
          created_at: string
          customer_id: string
          details: string
          dispute_reason: string | null
          event_address: string | null
          event_date: string
          event_type: string
          guests: number
          id: string
          paid_amount: number
          place_id: string
          quote_amount: number | null
          quote_note: string | null
          quoted_at: string | null
          ref: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          budget?: number | null
          commission?: number
          created_at?: string
          customer_id: string
          details: string
          dispute_reason?: string | null
          event_address?: string | null
          event_date: string
          event_type: string
          guests: number
          id?: string
          paid_amount?: number
          place_id: string
          quote_amount?: number | null
          quote_note?: string | null
          quoted_at?: string | null
          ref: string
          status?: string
          updated_at?: string
        }
        Update: {
          budget?: number | null
          commission?: number
          created_at?: string
          customer_id?: string
          details?: string
          dispute_reason?: string | null
          event_address?: string | null
          event_date?: string
          event_type?: string
          guests?: number
          id?: string
          paid_amount?: number
          place_id?: string
          quote_amount?: number | null
          quote_note?: string | null
          quoted_at?: string | null
          ref?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_catering_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
        ]
      }
      food_follows: {
        Row: {
          created_at: string
          notified_on: string | null
          place_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          notified_on?: string | null
          place_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          notified_on?: string | null
          place_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_follows_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
        ]
      }
      food_invites: {
        Row: {
          code: string
          created_at: string
          expires_at: string
          place_id: string
          role: string
          used_by: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          expires_at?: string
          place_id: string
          role: string
          used_by?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          expires_at?: string
          place_id?: string
          role?: string
          used_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "food_invites_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
        ]
      }
      food_items: {
        Row: {
          allergens: string[]
          available: boolean
          available_days: number[] | null
          available_from: string | null
          available_to: string | null
          category_id: string | null
          created_at: string
          daily_limit: number | null
          deleted_at: string | null
          description: string | null
          id: string
          name: string
          options: NonNullable<Json>
          photo_url: string | null
          place_id: string
          position: number
          prep_minutes: number | null
          price: number
          sold_count: number
          sold_on: string | null
          spicy: number
          tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allergens?: string[]
          available?: boolean
          available_days?: number[] | null
          available_from?: string | null
          available_to?: string | null
          category_id?: string | null
          created_at?: string
          daily_limit?: number | null
          deleted_at?: string | null
          description?: string | null
          id?: string
          name: string
          options?: NonNullable<Json>
          photo_url?: string | null
          place_id: string
          position?: number
          prep_minutes?: number | null
          price: number
          sold_count?: number
          sold_on?: string | null
          spicy?: number
          tags?: string[]
          updated_at?: string
        }
        Update: {
          allergens?: string[]
          available?: boolean
          available_days?: number[] | null
          available_from?: string | null
          available_to?: string | null
          category_id?: string | null
          created_at?: string
          daily_limit?: number | null
          deleted_at?: string | null
          description?: string | null
          id?: string
          name?: string
          options?: NonNullable<Json>
          photo_url?: string | null
          place_id?: string
          position?: number
          prep_minutes?: number | null
          price?: number
          sold_count?: number
          sold_on?: string | null
          spicy?: number
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "food_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_items_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
        ]
      }
      food_loyalty: {
        Row: {
          place_id: string
          rewards: number
          stamps: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          place_id: string
          rewards?: number
          stamps?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          place_id?: string
          rewards?: number
          stamps?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_loyalty_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
        ]
      }
      food_orders: {
        Row: {
          accepted_at: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          commission: number
          commission_pct: number
          completed_at: string | null
          created_at: string
          customer_id: string
          delivery_address: string | null
          delivery_fee: number
          delivery_id: string | null
          delivery_instructions: string | null
          delivery_lat: number | null
          delivery_lng: number | null
          delivery_quote: Json | null
          deposit_discount: number
          eta: string | null
          handled_by: string | null
          id: string
          items: NonNullable<Json>
          mode: string
          note: string | null
          parcel_id: string | null
          pass_value: number
          pass_wallet_id: string | null
          payment_status: string
          pickup_code: string
          place_id: string
          ready_at: string | null
          ref: string
          reservation_id: string | null
          reward_discount: number
          scheduled_for: string | null
          status: string
          subtotal: number
          table_label: string | null
          total_paid: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          commission?: number
          commission_pct?: number
          completed_at?: string | null
          created_at?: string
          customer_id: string
          delivery_address?: string | null
          delivery_fee?: number
          delivery_id?: string | null
          delivery_instructions?: string | null
          delivery_lat?: number | null
          delivery_lng?: number | null
          delivery_quote?: Json | null
          deposit_discount?: number
          eta?: string | null
          handled_by?: string | null
          id?: string
          items: NonNullable<Json>
          mode: string
          note?: string | null
          parcel_id?: string | null
          pass_value?: number
          pass_wallet_id?: string | null
          payment_status?: string
          pickup_code: string
          place_id: string
          ready_at?: string | null
          ref: string
          reservation_id?: string | null
          reward_discount?: number
          scheduled_for?: string | null
          status?: string
          subtotal: number
          table_label?: string | null
          total_paid?: number
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          commission?: number
          commission_pct?: number
          completed_at?: string | null
          created_at?: string
          customer_id?: string
          delivery_address?: string | null
          delivery_fee?: number
          delivery_id?: string | null
          delivery_instructions?: string | null
          delivery_lat?: number | null
          delivery_lng?: number | null
          delivery_quote?: Json | null
          deposit_discount?: number
          eta?: string | null
          handled_by?: string | null
          id?: string
          items?: NonNullable<Json>
          mode?: string
          note?: string | null
          parcel_id?: string | null
          pass_value?: number
          pass_wallet_id?: string | null
          payment_status?: string
          pickup_code?: string
          place_id?: string
          ready_at?: string | null
          ref?: string
          reservation_id?: string | null
          reward_discount?: number
          scheduled_for?: string | null
          status?: string
          subtotal?: number
          table_label?: string | null
          total_paid?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_orders_pass_wallet_id_fkey"
            columns: ["pass_wallet_id"]
            isOneToOne: false
            referencedRelation: "food_pass_wallets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_orders_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_orders_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "food_reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      food_pass_wallets: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          meal_value: number
          meals_left: number
          meals_total: number
          paid: number
          pass_id: string
          place_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          meal_value: number
          meals_left: number
          meals_total: number
          paid: number
          pass_id: string
          place_id: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          meal_value?: number
          meals_left?: number
          meals_total?: number
          paid?: number
          pass_id?: string
          place_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_pass_wallets_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: false
            referencedRelation: "food_passes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_pass_wallets_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
        ]
      }
      food_passes: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          meals: number
          name: string
          place_id: string
          price: number
          valid_days: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          meals: number
          name: string
          place_id: string
          price: number
          valid_days?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          meals?: number
          name?: string
          place_id?: string
          price?: number
          valid_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "food_passes_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
        ]
      }
      food_places: {
        Row: {
          accepts_preorder: boolean
          address: string
          admin_note: string | null
          air_conditioned: boolean
          allow_pay_later: boolean
          busy_extra_minutes: number
          busy_until: string | null
          city: string
          closed_note: string | null
          closed_until: string | null
          country: string
          cover_url: string | null
          created_at: string
          cuisines: string[]
          delivery_radius_km: number
          description: string | null
          district: string | null
          does_catering: boolean
          halal: boolean
          hygiene_doc_path: string | null
          hygiene_note: string | null
          hygiene_status: string
          id: string
          kind: string
          landmark: string | null
          lat: number | null
          lng: number | null
          logo_url: string | null
          loyalty_every: number | null
          loyalty_value: number
          min_order: number
          modes: string[]
          name: string
          opening_hours: NonNullable<Json>
          orders_count: number
          owner_id: string
          parking: boolean
          paused: boolean
          photos: string[]
          prep_minutes: number
          price_level: number
          published_at: string | null
          rating: number
          reservation_deposit: number
          reviews_count: number
          slug: string
          status: string
          tables_count: number
          takes_reservations: boolean
          terrace: boolean
          updated_at: string
          vehicle: string
          wifi: boolean
          _food_prep: number | null
        }
        ComputedFields: "_food_prep"
        Insert: {
          accepts_preorder?: boolean
          address: string
          admin_note?: string | null
          air_conditioned?: boolean
          allow_pay_later?: boolean
          busy_extra_minutes?: number
          busy_until?: string | null
          city: string
          closed_note?: string | null
          closed_until?: string | null
          country?: string
          cover_url?: string | null
          created_at?: string
          cuisines?: string[]
          delivery_radius_km?: number
          description?: string | null
          district?: string | null
          does_catering?: boolean
          halal?: boolean
          hygiene_doc_path?: string | null
          hygiene_note?: string | null
          hygiene_status?: string
          id?: string
          kind?: string
          landmark?: string | null
          lat?: number | null
          lng?: number | null
          logo_url?: string | null
          loyalty_every?: number | null
          loyalty_value?: number
          min_order?: number
          modes?: string[]
          name: string
          opening_hours?: NonNullable<Json>
          orders_count?: number
          owner_id: string
          parking?: boolean
          paused?: boolean
          photos?: string[]
          prep_minutes?: number
          price_level?: number
          published_at?: string | null
          rating?: number
          reservation_deposit?: number
          reviews_count?: number
          slug: string
          status?: string
          tables_count?: number
          takes_reservations?: boolean
          terrace?: boolean
          updated_at?: string
          vehicle?: string
          wifi?: boolean
        }
        Update: {
          accepts_preorder?: boolean
          address?: string
          admin_note?: string | null
          air_conditioned?: boolean
          allow_pay_later?: boolean
          busy_extra_minutes?: number
          busy_until?: string | null
          city?: string
          closed_note?: string | null
          closed_until?: string | null
          country?: string
          cover_url?: string | null
          created_at?: string
          cuisines?: string[]
          delivery_radius_km?: number
          description?: string | null
          district?: string | null
          does_catering?: boolean
          halal?: boolean
          hygiene_doc_path?: string | null
          hygiene_note?: string | null
          hygiene_status?: string
          id?: string
          kind?: string
          landmark?: string | null
          lat?: number | null
          lng?: number | null
          logo_url?: string | null
          loyalty_every?: number | null
          loyalty_value?: number
          min_order?: number
          modes?: string[]
          name?: string
          opening_hours?: NonNullable<Json>
          orders_count?: number
          owner_id?: string
          parking?: boolean
          paused?: boolean
          photos?: string[]
          prep_minutes?: number
          price_level?: number
          published_at?: string | null
          rating?: number
          reservation_deposit?: number
          reviews_count?: number
          slug?: string
          status?: string
          tables_count?: number
          takes_reservations?: boolean
          terrace?: boolean
          updated_at?: string
          vehicle?: string
          wifi?: boolean
        }
        Relationships: []
      }
      food_reservations: {
        Row: {
          answer_note: string | null
          at: string
          created_at: string
          credit_left: number
          customer_id: string
          deposit: number
          deposit_status: string
          id: string
          note: string | null
          occasion: string | null
          party: number
          place_id: string
          ref: string
          status: string
          table_label: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer_note?: string | null
          at: string
          created_at?: string
          credit_left?: number
          customer_id: string
          deposit?: number
          deposit_status?: string
          id?: string
          note?: string | null
          occasion?: string | null
          party: number
          place_id: string
          ref: string
          status?: string
          table_label?: string | null
          updated_at?: string
        }
        Update: {
          answer_note?: string | null
          at?: string
          created_at?: string
          credit_left?: number
          customer_id?: string
          deposit?: number
          deposit_status?: string
          id?: string
          note?: string | null
          occasion?: string | null
          party?: number
          place_id?: string
          ref?: string
          status?: string
          table_label?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_reservations_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
        ]
      }
      food_reviews: {
        Row: {
          comment: string | null
          created_at: string
          customer_id: string
          hidden: boolean
          id: string
          order_id: string
          place_id: string
          rating: number
          reply: string | null
          speed: number | null
          taste: number | null
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          customer_id: string
          hidden?: boolean
          id?: string
          order_id: string
          place_id: string
          rating: number
          reply?: string | null
          speed?: number | null
          taste?: number | null
        }
        Update: {
          comment?: string | null
          created_at?: string
          customer_id?: string
          hidden?: boolean
          id?: string
          order_id?: string
          place_id?: string
          rating?: number
          reply?: string | null
          speed?: number | null
          taste?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "food_reviews_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "food_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_reviews_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
        ]
      }
      food_special_plans: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          name: string
          photo_url: string | null
          place_id: string
          portions: number | null
          price: number
          weekday: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name: string
          photo_url?: string | null
          place_id: string
          portions?: number | null
          price: number
          weekday: number
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          photo_url?: string | null
          place_id?: string
          portions?: number | null
          price?: number
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "food_special_plans_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
        ]
      }
      food_specials: {
        Row: {
          available_from: string | null
          available_to: string | null
          created_at: string
          day: string
          description: string | null
          id: string
          item_id: string | null
          kind: string
          name: string
          old_price: number | null
          photo_url: string | null
          place_id: string
          plan_id: string | null
          portions: number | null
          price: number
          sold: number
        }
        ComputedFields: never
        Insert: {
          available_from?: string | null
          available_to?: string | null
          created_at?: string
          day: string
          description?: string | null
          id?: string
          item_id?: string | null
          kind?: string
          name: string
          old_price?: number | null
          photo_url?: string | null
          place_id: string
          plan_id?: string | null
          portions?: number | null
          price: number
          sold?: number
        }
        Update: {
          available_from?: string | null
          available_to?: string | null
          created_at?: string
          day?: string
          description?: string | null
          id?: string
          item_id?: string | null
          kind?: string
          name?: string
          old_price?: number | null
          photo_url?: string | null
          place_id?: string
          plan_id?: string | null
          portions?: number | null
          price?: number
          sold?: number
        }
        Relationships: [
          {
            foreignKeyName: "food_specials_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "food_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_specials_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_specials_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "food_special_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      food_staff: {
        Row: {
          joined_at: string
          place_id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          joined_at?: string
          place_id: string
          role: string
          user_id: string
        }
        Update: {
          joined_at?: string
          place_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_staff_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "food_places"
            referencedColumns: ["id"]
          },
        ]
      }
      freelance_profiles: {
        Row: {
          alert_preferences: Json | null
          availability: string | null
          bio: string | null
          contract_types: string[]
          created_at: string
          cv_path: string | null
          cv_text: string | null
          cv_url: string | null
          education: string | null
          experience_years: number | null
          featured_until: string | null
          hourly_rate: number | null
          id: string
          interests: string[] | null
          is_featured: boolean
          languages: string[]
          location: string | null
          open_to_work: boolean
          photo_url: string | null
          portfolio_urls: string[] | null
          realizations: Json | null
          skills: string[] | null
          social_links: Json | null
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          alert_preferences?: Json | null
          availability?: string | null
          bio?: string | null
          contract_types?: string[]
          created_at?: string
          cv_path?: string | null
          cv_text?: string | null
          cv_url?: string | null
          education?: string | null
          experience_years?: number | null
          featured_until?: string | null
          hourly_rate?: number | null
          id?: string
          interests?: string[] | null
          is_featured?: boolean
          languages?: string[]
          location?: string | null
          open_to_work?: boolean
          photo_url?: string | null
          portfolio_urls?: string[] | null
          realizations?: Json | null
          skills?: string[] | null
          social_links?: Json | null
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          alert_preferences?: Json | null
          availability?: string | null
          bio?: string | null
          contract_types?: string[]
          created_at?: string
          cv_path?: string | null
          cv_text?: string | null
          cv_url?: string | null
          education?: string | null
          experience_years?: number | null
          featured_until?: string | null
          hourly_rate?: number | null
          id?: string
          interests?: string[] | null
          is_featured?: boolean
          languages?: string[]
          location?: string | null
          open_to_work?: boolean
          photo_url?: string | null
          portfolio_urls?: string[] | null
          realizations?: Json | null
          skills?: string[] | null
          social_links?: Json | null
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      geo_cities: {
        Row: {
          country: string
          id: number
          key: string | null
          lat: number
          lng: number
          name: string
        }
        ComputedFields: never
        Insert: {
          country: string
          id?: number
          key?: never
          lat: number
          lng: number
          name: string
        }
        Update: {
          country?: string
          id?: number
          key?: never
          lat?: number
          lng?: number
          name?: string
        }
        Relationships: []
      }
      group_buy_participants: {
        Row: {
          amount_held: number
          created_at: string
          fee_held: number
          group_buy_id: string
          id: string
          order_id: string | null
          quantity: number
          shipping_address: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_held: number
          created_at?: string
          fee_held?: number
          group_buy_id: string
          id?: string
          order_id?: string | null
          quantity: number
          shipping_address?: string | null
          status?: string
          user_id: string
        }
        Update: {
          amount_held?: number
          created_at?: string
          fee_held?: number
          group_buy_id?: string
          id?: string
          order_id?: string | null
          quantity?: number
          shipping_address?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_buy_participants_group_buy_id_fkey"
            columns: ["group_buy_id"]
            isOneToOne: false
            referencedRelation: "group_buys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_buy_participants_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      group_buys: {
        Row: {
          created_at: string
          current_qty: number
          deadline: string
          group_price: number
          id: string
          product_id: string
          seller_id: string
          status: string
          target_qty: number
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_qty?: number
          deadline: string
          group_price: number
          id?: string
          product_id: string
          seller_id: string
          status?: string
          target_qty: number
          variant_id?: string | null
        }
        Update: {
          created_at?: string
          current_qty?: number
          deadline?: string
          group_price?: number
          id?: string
          product_id?: string
          seller_id?: string
          status?: string
          target_qty?: number
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "group_buys_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_buys_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      interview_answers: {
        Row: {
          created_at: string
          duration_s: number | null
          evaluation: Json | null
          id: string
          interview_id: string
          metrics: NonNullable<Json>
          question: string
          question_id: string
          transcript: string | null
          video_path: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_s?: number | null
          evaluation?: Json | null
          id?: string
          interview_id: string
          metrics?: NonNullable<Json>
          question: string
          question_id: string
          transcript?: string | null
          video_path?: string | null
        }
        Update: {
          created_at?: string
          duration_s?: number | null
          evaluation?: Json | null
          id?: string
          interview_id?: string
          metrics?: NonNullable<Json>
          question?: string
          question_id?: string
          transcript?: string | null
          video_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "interview_answers_interview_id_fkey"
            columns: ["interview_id"]
            isOneToOne: false
            referencedRelation: "interviews"
            referencedColumns: ["id"]
          },
        ]
      }
      interviews: {
        Row: {
          application_id: string
          cancel_reason: string | null
          candidate_id: string
          completed_at: string | null
          consent_at: string | null
          created_at: string
          duration_min: number
          employer_id: string
          employer_notes: string | null
          expires_at: string | null
          external_url: string | null
          id: string
          job_id: string
          kind: string
          questions: NonNullable<Json>
          report: Json | null
          room_code: string
          scheduled_at: string | null
          scorecard: Json | null
          started_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          cancel_reason?: string | null
          candidate_id: string
          completed_at?: string | null
          consent_at?: string | null
          created_at?: string
          duration_min?: number
          employer_id: string
          employer_notes?: string | null
          expires_at?: string | null
          external_url?: string | null
          id?: string
          job_id: string
          kind: string
          questions?: NonNullable<Json>
          report?: Json | null
          room_code?: string
          scheduled_at?: string | null
          scorecard?: Json | null
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          application_id?: string
          cancel_reason?: string | null
          candidate_id?: string
          completed_at?: string | null
          consent_at?: string | null
          created_at?: string
          duration_min?: number
          employer_id?: string
          employer_notes?: string | null
          expires_at?: string | null
          external_url?: string | null
          id?: string
          job_id?: string
          kind?: string
          questions?: NonNullable<Json>
          report?: Json | null
          room_code?: string
          scheduled_at?: string | null
          scorecard?: Json | null
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "interviews_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interviews_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount: number
          buyer_id: string
          id: string
          issued_at: string
          number: string
          order_id: string
          seller_id: string
          vat_amount: number
          vat_rate: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          buyer_id: string
          id?: string
          issued_at?: string
          number: string
          order_id: string
          seller_id: string
          vat_amount?: number
          vat_rate?: number
        }
        Update: {
          amount?: number
          buyer_id?: string
          id?: string
          issued_at?: string
          number?: string
          order_id?: string
          seller_id?: string
          vat_amount?: number
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      job_queue: {
        Row: {
          attempts: number
          created_at: string
          finished_at: string | null
          id: number
          kind: string
          last_error: string | null
          max_attempts: number
          payload: NonNullable<Json>
          run_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          finished_at?: string | null
          id?: never
          kind: string
          last_error?: string | null
          max_attempts?: number
          payload?: NonNullable<Json>
          run_at?: string
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          finished_at?: string | null
          id?: never
          kind?: string
          last_error?: string | null
          max_attempts?: number
          payload?: NonNullable<Json>
          run_at?: string
          status?: string
        }
        Relationships: []
      }
      jobs: {
        Row: {
          ai_interview: boolean
          blind_review: boolean
          budget_max: number | null
          budget_min: number | null
          category_id: string | null
          company_name: string | null
          contract_type: string
          country: string | null
          created_at: string
          deadline: string | null
          description: string | null
          education_level: string | null
          employer_id: string
          experience_min: number
          featured_until: string | null
          id: string
          interview_questions: NonNullable<Json>
          is_active: boolean | null
          is_featured: boolean
          job_type: string | null
          languages: string[]
          location: string | null
          nice_to_have: string[]
          openings: number
          pay_period: string
          remote_mode: string
          screening_questions: NonNullable<Json>
          skill_weights: NonNullable<Json>
          skills_required: string[] | null
          title: string
          updated_at: string
          views: number
        }
        ComputedFields: never
        Insert: {
          ai_interview?: boolean
          blind_review?: boolean
          budget_max?: number | null
          budget_min?: number | null
          category_id?: string | null
          company_name?: string | null
          contract_type?: string
          country?: string | null
          created_at?: string
          deadline?: string | null
          description?: string | null
          education_level?: string | null
          employer_id: string
          experience_min?: number
          featured_until?: string | null
          id?: string
          interview_questions?: NonNullable<Json>
          is_active?: boolean | null
          is_featured?: boolean
          job_type?: string | null
          languages?: string[]
          location?: string | null
          nice_to_have?: string[]
          openings?: number
          pay_period?: string
          remote_mode?: string
          screening_questions?: NonNullable<Json>
          skill_weights?: NonNullable<Json>
          skills_required?: string[] | null
          title: string
          updated_at?: string
          views?: number
        }
        Update: {
          ai_interview?: boolean
          blind_review?: boolean
          budget_max?: number | null
          budget_min?: number | null
          category_id?: string | null
          company_name?: string | null
          contract_type?: string
          country?: string | null
          created_at?: string
          deadline?: string | null
          description?: string | null
          education_level?: string | null
          employer_id?: string
          experience_min?: number
          featured_until?: string | null
          id?: string
          interview_questions?: NonNullable<Json>
          is_active?: boolean | null
          is_featured?: boolean
          job_type?: string | null
          languages?: string[]
          location?: string | null
          nice_to_have?: string[]
          openings?: number
          pay_period?: string
          remote_mode?: string
          screening_questions?: NonNullable<Json>
          skill_weights?: NonNullable<Json>
          skills_required?: string[] | null
          title?: string
          updated_at?: string
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "jobs_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      known_devices: {
        Row: {
          device_hash: string
          first_seen: string
          label: string | null
          last_seen: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          device_hash: string
          first_seen?: string
          label?: string | null
          last_seen?: string
          user_id: string
        }
        Update: {
          device_hash?: string
          first_seen?: string
          label?: string | null
          last_seen?: string
          user_id?: string
        }
        Relationships: []
      }
      kyc_documents: {
        Row: {
          document_type: string
          document_url: string
          id: string
          rejection_reason: string | null
          reviewed_at: string | null
          status: string
          submitted_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          document_type: string
          document_url: string
          id?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          status?: string
          submitted_at?: string
          user_id: string
        }
        Update: {
          document_type?: string
          document_url?: string
          id?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          status?: string
          submitted_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ledger_entries: {
        Row: {
          account: string
          created_at: string
          credit: number
          debit: number
          id: number
          txn_id: string
        }
        ComputedFields: never
        Insert: {
          account: string
          created_at?: string
          credit?: number
          debit?: number
          id?: never
          txn_id: string
        }
        Update: {
          account?: string
          created_at?: string
          credit?: number
          debit?: number
          id?: never
          txn_id?: string
        }
        Relationships: []
      }
      legal_documents: {
        Row: {
          content: string
          country: string
          doc_type: string
          id: string
          is_active: boolean
          published_at: string
          title: string
          version: string
        }
        ComputedFields: never
        Insert: {
          content: string
          country?: string
          doc_type: string
          id?: string
          is_active?: boolean
          published_at?: string
          title: string
          version: string
        }
        Update: {
          content?: string
          country?: string
          doc_type?: string
          id?: string
          is_active?: boolean
          published_at?: string
          title?: string
          version?: string
        }
        Relationships: []
      }
      live_sessions: {
        Row: {
          cancelled: boolean
          created_at: string
          description: string | null
          duration_min: number
          id: string
          product_ids: string[]
          seller_id: string
          starts_at: string
          stream_url: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          cancelled?: boolean
          created_at?: string
          description?: string | null
          duration_min?: number
          id?: string
          product_ids?: string[]
          seller_id: string
          starts_at: string
          stream_url?: string | null
          title: string
        }
        Update: {
          cancelled?: boolean
          created_at?: string
          description?: string | null
          duration_min?: number
          id?: string
          product_ids?: string[]
          seller_id?: string
          starts_at?: string
          stream_url?: string | null
          title?: string
        }
        Relationships: []
      }
      login_attempts: {
        Row: {
          email_hash: string
          failures: number
          last_lock: string | null
          lock_count: number
          locked_until: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          email_hash: string
          failures?: number
          last_lock?: string | null
          lock_count?: number
          locked_until?: string | null
          updated_at?: string
        }
        Update: {
          email_hash?: string
          failures?: number
          last_lock?: string | null
          lock_count?: number
          locked_until?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      loyalty_points: {
        Row: {
          created_at: string
          id: string
          level: string
          points: number
          total_earned: number
          total_spent: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          level?: string
          points?: number
          total_earned?: number
          total_spent?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          level?: string
          points?: number
          total_earned?: number
          total_spent?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      loyalty_transactions: {
        Row: {
          created_at: string
          description: string | null
          id: string
          points: number
          reference_id: string | null
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          points: number
          reference_id?: string | null
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          points?: number
          reference_id?: string | null
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      market_prices: {
        Row: {
          city: string
          id: number
          label: string
          price: number
          source: string | null
          unit: string
          updated_at: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          city?: string
          id?: number
          label: string
          price: number
          source?: string | null
          unit: string
          updated_at?: string
          verified?: boolean
        }
        Update: {
          city?: string
          id?: number
          label?: string
          price?: number
          source?: string | null
          unit?: string
          updated_at?: string
          verified?: boolean
        }
        Relationships: []
      }
      merchant_commissions: {
        Row: {
          note: string | null
          sale_rate: number | null
          service_rate: number | null
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          note?: string | null
          sale_rate?: number | null
          service_rate?: number | null
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          note?: string | null
          sale_rate?: number | null
          service_rate?: number | null
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      merchant_invites: {
        Row: {
          activated_at: string | null
          agent_id: string
          business_name: string
          business_type: string
          city: string | null
          claimed_at: string | null
          claimed_by: string | null
          code: string
          created_at: string
          id: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          agent_id: string
          business_name: string
          business_type: string
          city?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          code: string
          created_at?: string
          id?: string
          note?: string | null
        }
        Update: {
          activated_at?: string | null
          agent_id?: string
          business_name?: string
          business_type?: string
          city?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          code?: string
          created_at?: string
          id?: string
          note?: string | null
        }
        Relationships: []
      }
      message_translations: {
        Row: {
          content: string
          created_at: string
          lang: string
          message_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          lang: string
          message_id: string
        }
        Update: {
          content?: string
          created_at?: string
          lang?: string
          message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_translations_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          attachment_name: string | null
          attachment_url: string | null
          content: string
          conversation_id: string
          created_at: string
          id: string
          is_ai: boolean
          is_read: boolean | null
          location_data: Json | null
          message_type: string
          receiver_id: string
          risk: string | null
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          attachment_name?: string | null
          attachment_url?: string | null
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          is_ai?: boolean
          is_read?: boolean | null
          location_data?: Json | null
          message_type?: string
          receiver_id: string
          risk?: string | null
          sender_id: string
        }
        Update: {
          attachment_name?: string | null
          attachment_url?: string | null
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          is_ai?: boolean
          is_read?: boolean | null
          location_data?: Json | null
          message_type?: string
          receiver_id?: string
          risk?: string | null
          sender_id?: string
        }
        Relationships: []
      }
      mfa_recovery_codes: {
        Row: {
          code_hash: string
          created_at: string
          id: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          id?: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          code_hash?: string
          created_at?: string
          id?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      mobility_agencies: {
        Row: {
          address: string | null
          city: string
          country: string
          cover_url: string | null
          created_at: string
          default_driver_share: number
          description: string | null
          id: string
          license_number: string | null
          logo_url: string | null
          name: string
          opening_hours: string | null
          owner_id: string
          review_note: string | null
          slug: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city: string
          country?: string
          cover_url?: string | null
          created_at?: string
          default_driver_share?: number
          description?: string | null
          id?: string
          license_number?: string | null
          logo_url?: string | null
          name: string
          opening_hours?: string | null
          owner_id: string
          review_note?: string | null
          slug: string
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string
          country?: string
          cover_url?: string | null
          created_at?: string
          default_driver_share?: number
          description?: string | null
          id?: string
          license_number?: string | null
          logo_url?: string | null
          name?: string
          opening_hours?: string | null
          owner_id?: string
          review_note?: string | null
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      mobility_agency_drivers: {
        Row: {
          agency_id: string
          driver_id: string
          joined_at: string
          removed_at: string | null
          share_pct: number
          status: string
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          driver_id: string
          joined_at?: string
          removed_at?: string | null
          share_pct?: number
          status?: string
          vehicle_id?: string | null
        }
        Update: {
          agency_id?: string
          driver_id?: string
          joined_at?: string
          removed_at?: string | null
          share_pct?: number
          status?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mobility_agency_drivers_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "mobility_agencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mobility_agency_drivers_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "mobility_vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      mobility_agency_invites: {
        Row: {
          agency_id: string
          code: string
          created_at: string
          created_by: string | null
          expires_at: string
          used_at: string | null
          used_by: string | null
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          code: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          agency_id?: string
          code?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mobility_agency_invites_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "mobility_agencies"
            referencedColumns: ["id"]
          },
        ]
      }
      mobility_blocks: {
        Row: {
          created_at: string
          end_date: string
          id: string
          owner_id: string
          reason: string | null
          start_date: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          owner_id: string
          reason?: string | null
          start_date: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          owner_id?: string
          reason?: string | null
          start_date?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mobility_blocks_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "mobility_vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      mobility_documents: {
        Row: {
          created_at: string
          doc_type: string
          expires_at: string
          file_path: string
          id: string
          owner_id: string
          reminded_at: string | null
          review_note: string | null
          status: string
          updated_at: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          doc_type: string
          expires_at: string
          file_path: string
          id?: string
          owner_id: string
          reminded_at?: string | null
          review_note?: string | null
          status?: string
          updated_at?: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          doc_type?: string
          expires_at?: string
          file_path?: string
          id?: string
          owner_id?: string
          reminded_at?: string | null
          review_note?: string | null
          status?: string
          updated_at?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mobility_documents_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "mobility_vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      mobility_flags: {
        Row: {
          created_at: string
          detail: string | null
          id: string
          kind: string
          trip_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: string | null
          id?: string
          kind: string
          trip_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          detail?: string | null
          id?: string
          kind?: string
          trip_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mobility_flags_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "mobility_trips"
            referencedColumns: ["id"]
          },
        ]
      }
      mobility_inspections: {
        Row: {
          created_at: string
          damages: string | null
          fuel_pct: number | null
          id: string
          km: number | null
          made_by: string | null
          phase: string
          photos: string[]
          rider_at: string | null
          rider_note: string | null
          rider_ok: boolean | null
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          damages?: string | null
          fuel_pct?: number | null
          id?: string
          km?: number | null
          made_by?: string | null
          phase: string
          photos?: string[]
          rider_at?: string | null
          rider_note?: string | null
          rider_ok?: boolean | null
          trip_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          damages?: string | null
          fuel_pct?: number | null
          id?: string
          km?: number | null
          made_by?: string | null
          phase?: string
          photos?: string[]
          rider_at?: string | null
          rider_note?: string | null
          rider_ok?: boolean | null
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mobility_inspections_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "mobility_trips"
            referencedColumns: ["id"]
          },
        ]
      }
      mobility_maintenance: {
        Row: {
          cost: number
          created_at: string
          done_on: string
          id: string
          kind: string
          km: number | null
          next_due_km: number | null
          next_due_on: string | null
          note: string | null
          owner_id: string
          reminded_at: string | null
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          cost?: number
          created_at?: string
          done_on: string
          id?: string
          kind: string
          km?: number | null
          next_due_km?: number | null
          next_due_on?: string | null
          note?: string | null
          owner_id: string
          reminded_at?: string | null
          vehicle_id: string
        }
        Update: {
          cost?: number
          created_at?: string
          done_on?: string
          id?: string
          kind?: string
          km?: number | null
          next_due_km?: number | null
          next_due_on?: string | null
          note?: string | null
          owner_id?: string
          reminded_at?: string | null
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mobility_maintenance_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "mobility_vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      mobility_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          sender_id: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          sender_id: string
          trip_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          sender_id?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mobility_messages_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "mobility_trips"
            referencedColumns: ["id"]
          },
        ]
      }
      mobility_operators: {
        Row: {
          cancellations: number
          created_at: string
          fleet_pro_until: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancellations?: number
          created_at?: string
          fleet_pro_until?: string | null
          user_id: string
        }
        Update: {
          cancellations?: number
          created_at?: string
          fleet_pro_until?: string | null
          user_id?: string
        }
        Relationships: []
      }
      mobility_places: {
        Row: {
          address: string
          created_at: string
          id: string
          label: string
          lat: number | null
          lng: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address: string
          created_at?: string
          id?: string
          label: string
          lat?: number | null
          lng?: number | null
          user_id: string
        }
        Update: {
          address?: string
          created_at?: string
          id?: string
          label?: string
          lat?: number | null
          lng?: number | null
          user_id?: string
        }
        Relationships: []
      }
      mobility_riders: {
        Row: {
          rating: number
          ratings_count: number
          suspended_until: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          rating?: number
          ratings_count?: number
          suspended_until?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          rating?: number
          ratings_count?: number
          suspended_until?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      mobility_shares: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string
          token: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          expires_at: string
          token: string
          trip_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string
          token?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mobility_shares_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "mobility_trips"
            referencedColumns: ["id"]
          },
        ]
      }
      mobility_sos: {
        Row: {
          created_at: string
          handled_at: string | null
          handled_by: string | null
          handled_note: string | null
          id: string
          lat: number | null
          lng: number | null
          note: string | null
          status: string
          trip_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          handled_note?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          note?: string | null
          status?: string
          trip_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          handled_note?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          note?: string | null
          status?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mobility_sos_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "mobility_trips"
            referencedColumns: ["id"]
          },
        ]
      }
      mobility_trips: {
        Row: {
          accepted_at: string | null
          amount_held: number
          arrived_at: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          code: string
          commission: number
          commission_pct: number
          company_id: string | null
          completed_at: string | null
          created_at: string
          days: number | null
          deposit: number
          deposit_held: number
          dispute_reason: string | null
          disputed_at: string | null
          distance_km: number | null
          driver_id: string | null
          dropoff_address: string | null
          dropoff_lat: number | null
          dropoff_lng: number | null
          end_at: string | null
          expires_at: string | null
          fleet_share: number
          hours: number | null
          id: string
          kind: string
          note: string | null
          passengers: number
          payment_mode: string
          pickup_address: string
          pickup_lat: number | null
          pickup_lng: number | null
          price: number
          promo_discount: number
          promo_id: string | null
          provider_id: string | null
          provider_lat: number | null
          provider_lng: number | null
          provider_seen_at: string | null
          rating: number | null
          resolution: string | null
          review: string | null
          rider_id: string
          rider_rating: number | null
          rider_review: string | null
          scope: string
          service: string
          start_at: string
          started_at: string | null
          status: string
          updated_at: string
          vehicle_id: string | null
          with_driver: boolean
          _mobility_settle: number | null
        }
        ComputedFields: "_mobility_settle"
        Insert: {
          accepted_at?: string | null
          amount_held?: number
          arrived_at?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          code?: string
          commission?: number
          commission_pct?: number
          company_id?: string | null
          completed_at?: string | null
          created_at?: string
          days?: number | null
          deposit?: number
          deposit_held?: number
          dispute_reason?: string | null
          disputed_at?: string | null
          distance_km?: number | null
          driver_id?: string | null
          dropoff_address?: string | null
          dropoff_lat?: number | null
          dropoff_lng?: number | null
          end_at?: string | null
          expires_at?: string | null
          fleet_share?: number
          hours?: number | null
          id?: string
          kind: string
          note?: string | null
          passengers?: number
          payment_mode: string
          pickup_address: string
          pickup_lat?: number | null
          pickup_lng?: number | null
          price: number
          promo_discount?: number
          promo_id?: string | null
          provider_id?: string | null
          provider_lat?: number | null
          provider_lng?: number | null
          provider_seen_at?: string | null
          rating?: number | null
          resolution?: string | null
          review?: string | null
          rider_id: string
          rider_rating?: number | null
          rider_review?: string | null
          scope?: string
          service: string
          start_at?: string
          started_at?: string | null
          status?: string
          updated_at?: string
          vehicle_id?: string | null
          with_driver?: boolean
        }
        Update: {
          accepted_at?: string | null
          amount_held?: number
          arrived_at?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          code?: string
          commission?: number
          commission_pct?: number
          company_id?: string | null
          completed_at?: string | null
          created_at?: string
          days?: number | null
          deposit?: number
          deposit_held?: number
          dispute_reason?: string | null
          disputed_at?: string | null
          distance_km?: number | null
          driver_id?: string | null
          dropoff_address?: string | null
          dropoff_lat?: number | null
          dropoff_lng?: number | null
          end_at?: string | null
          expires_at?: string | null
          fleet_share?: number
          hours?: number | null
          id?: string
          kind?: string
          note?: string | null
          passengers?: number
          payment_mode?: string
          pickup_address?: string
          pickup_lat?: number | null
          pickup_lng?: number | null
          price?: number
          promo_discount?: number
          promo_id?: string | null
          provider_id?: string | null
          provider_lat?: number | null
          provider_lng?: number | null
          provider_seen_at?: string | null
          rating?: number | null
          resolution?: string | null
          review?: string | null
          rider_id?: string
          rider_rating?: number | null
          rider_review?: string | null
          scope?: string
          service?: string
          start_at?: string
          started_at?: string | null
          status?: string
          updated_at?: string
          vehicle_id?: string | null
          with_driver?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "mobility_trips_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mobility_trips_promo_id_fkey"
            columns: ["promo_id"]
            isOneToOne: false
            referencedRelation: "promo_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mobility_trips_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "mobility_vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      mobility_vehicles: {
        Row: {
          city: string
          color: string | null
          company_name: string | null
          country: string
          created_at: string
          deposit: number
          description: string | null
          id: string
          is_available: boolean
          kind: string
          lat: number | null
          lng: number | null
          make: string
          model: string | null
          operator: string
          out_of_city: boolean
          owner_id: string
          photo_url: string | null
          plate: string
          price_per_day: number | null
          price_per_day_driver: number | null
          price_per_hour: number | null
          price_per_month: number | null
          price_per_week: number | null
          rating: number
          ratings_count: number
          review_note: string | null
          seats: number
          seen_at: string | null
          self_drive: boolean
          status: string
          trips: number
          updated_at: string
          with_driver: boolean
          year: number | null
          mobility_required_docs: string[] | null
        }
        ComputedFields: "mobility_required_docs"
        Insert: {
          city: string
          color?: string | null
          company_name?: string | null
          country?: string
          created_at?: string
          deposit?: number
          description?: string | null
          id?: string
          is_available?: boolean
          kind: string
          lat?: number | null
          lng?: number | null
          make: string
          model?: string | null
          operator?: string
          out_of_city?: boolean
          owner_id: string
          photo_url?: string | null
          plate: string
          price_per_day?: number | null
          price_per_day_driver?: number | null
          price_per_hour?: number | null
          price_per_month?: number | null
          price_per_week?: number | null
          rating?: number
          ratings_count?: number
          review_note?: string | null
          seats?: number
          seen_at?: string | null
          self_drive?: boolean
          status?: string
          trips?: number
          updated_at?: string
          with_driver?: boolean
          year?: number | null
        }
        Update: {
          city?: string
          color?: string | null
          company_name?: string | null
          country?: string
          created_at?: string
          deposit?: number
          description?: string | null
          id?: string
          is_available?: boolean
          kind?: string
          lat?: number | null
          lng?: number | null
          make?: string
          model?: string | null
          operator?: string
          out_of_city?: boolean
          owner_id?: string
          photo_url?: string | null
          plate?: string
          price_per_day?: number | null
          price_per_day_driver?: number | null
          price_per_hour?: number | null
          price_per_month?: number | null
          price_per_week?: number | null
          rating?: number
          ratings_count?: number
          review_note?: string | null
          seats?: number
          seen_at?: string | null
          self_drive?: boolean
          status?: string
          trips?: number
          updated_at?: string
          with_driver?: boolean
          year?: number | null
        }
        Relationships: []
      }
      moderation_flags: {
        Row: {
          created_at: string
          id: string
          reasons: NonNullable<Json>
          reviewed_by: string | null
          severity: string
          source: string
          status: string
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reasons?: NonNullable<Json>
          reviewed_by?: string | null
          severity: string
          source: string
          status?: string
          target_id: string
          target_type: string
        }
        Update: {
          created_at?: string
          id?: string
          reasons?: NonNullable<Json>
          reviewed_by?: string | null
          severity?: string
          source?: string
          status?: string
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      news_posts: {
        Row: {
          author_id: string
          body: string
          category: string
          created_at: string
          id: string
          image_url: string | null
          is_pinned: boolean
          link_url: string | null
          published_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          body: string
          category?: string
          created_at?: string
          id?: string
          image_url?: string | null
          is_pinned?: boolean
          link_url?: string | null
          published_at?: string
          title: string
        }
        Update: {
          author_id?: string
          body?: string
          category?: string
          created_at?: string
          id?: string
          image_url?: string | null
          is_pinned?: boolean
          link_url?: string | null
          published_at?: string
          title?: string
        }
        Relationships: []
      }
      newsletter_subscribers: {
        Row: {
          confirmed_at: string | null
          created_at: string
          email: string
          id: string
          source: string | null
          token: string
          unsubscribed_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          created_at?: string
          email: string
          id?: string
          source?: string | null
          token?: string
          unsubscribed_at?: string | null
          user_id?: string | null
        }
        Update: {
          confirmed_at?: string | null
          created_at?: string
          email?: string
          id?: string
          source?: string | null
          token?: string
          unsubscribed_at?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      notification_deliveries: {
        Row: {
          channel: string
          created_at: string
          detail: string | null
          id: number
          notification_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          detail?: string | null
          id?: never
          notification_id: string
          status: string
        }
        Update: {
          channel?: string
          created_at?: string
          detail?: string | null
          id?: never
          notification_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          data: Json | null
          id: string
          is_read: boolean | null
          message: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: Json | null
          id?: string
          is_read?: boolean | null
          message?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          data?: Json | null
          id?: string
          is_read?: boolean | null
          message?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      ops_alerts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          detail: NonNullable<Json>
          id: number
          key: string
          last_seen_at: string
          message: string | null
          opened_at: string
          resolved_at: string | null
          seen_count: number
          severity: string
          team: string
          title: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          detail?: NonNullable<Json>
          id?: number
          key: string
          last_seen_at?: string
          message?: string | null
          opened_at?: string
          resolved_at?: string | null
          seen_count?: number
          severity?: string
          team?: string
          title: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          detail?: NonNullable<Json>
          id?: number
          key?: string
          last_seen_at?: string
          message?: string | null
          opened_at?: string
          resolved_at?: string | null
          seen_count?: number
          severity?: string
          team?: string
          title?: string
        }
        Relationships: []
      }
      order_codes: {
        Row: {
          attempts: number
          buyer_id: string
          code: string
          order_id: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          buyer_id: string
          code: string
          order_id: string
          used_at?: string | null
        }
        Update: {
          attempts?: number
          buyer_id?: string
          code?: string
          order_id?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_codes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          actual_delivery: string | null
          address_id: string | null
          buyer_fee: number
          buyer_id: string
          created_at: string
          delivery_fee_estimate: number | null
          delivery_location: Json | null
          delivery_status: string | null
          delivery_zone_id: string | null
          estimated_delivery: string | null
          fee_total: number | null
          fulfillment_method: string
          id: string
          notes: string | null
          payment_mode: string
          payment_status: string | null
          pickup_point_id: string | null
          product_id: string | null
          quantity: number
          seller_id: string
          service_id: string | null
          shipping_address: string | null
          source: string | null
          source_id: string | null
          status: string
          total_price: number
          tracking_number: string | null
          unit_price: number | null
          updated_at: string
          variant_id: string | null
          variant_label: string | null
        }
        ComputedFields: never
        Insert: {
          actual_delivery?: string | null
          address_id?: string | null
          buyer_fee?: number
          buyer_id: string
          created_at?: string
          delivery_fee_estimate?: number | null
          delivery_location?: Json | null
          delivery_status?: string | null
          delivery_zone_id?: string | null
          estimated_delivery?: string | null
          fee_total?: number | null
          fulfillment_method?: string
          id?: string
          notes?: string | null
          payment_mode?: string
          payment_status?: string | null
          pickup_point_id?: string | null
          product_id?: string | null
          quantity?: number
          seller_id: string
          service_id?: string | null
          shipping_address?: string | null
          source?: string | null
          source_id?: string | null
          status?: string
          total_price: number
          tracking_number?: string | null
          unit_price?: number | null
          updated_at?: string
          variant_id?: string | null
          variant_label?: string | null
        }
        Update: {
          actual_delivery?: string | null
          address_id?: string | null
          buyer_fee?: number
          buyer_id?: string
          created_at?: string
          delivery_fee_estimate?: number | null
          delivery_location?: Json | null
          delivery_status?: string | null
          delivery_zone_id?: string | null
          estimated_delivery?: string | null
          fee_total?: number | null
          fulfillment_method?: string
          id?: string
          notes?: string | null
          payment_mode?: string
          payment_status?: string | null
          pickup_point_id?: string | null
          product_id?: string | null
          quantity?: number
          seller_id?: string
          service_id?: string | null
          shipping_address?: string | null
          source?: string | null
          source_id?: string | null
          status?: string
          total_price?: number
          tracking_number?: string | null
          unit_price?: number | null
          updated_at?: string
          variant_id?: string | null
          variant_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_address_id_fkey"
            columns: ["address_id"]
            isOneToOne: false
            referencedRelation: "addresses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_delivery_zone_fk"
            columns: ["delivery_zone_id"]
            isOneToOne: false
            referencedRelation: "delivery_zones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_pickup_point_fk"
            columns: ["pickup_point_id"]
            isOneToOne: false
            referencedRelation: "pickup_points"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      parcels: {
        Row: {
          cancelled_at: string | null
          code_attempts: number
          created_at: string
          declared_value: number
          delivered_at: string | null
          description: string
          distance_km: number
          dropoff_address: string
          dropoff_instructions: string | null
          dropoff_lat: number | null
          dropoff_lng: number | null
          fragile: boolean
          handover_code: string
          id: string
          paid_at: string | null
          paid_by: string | null
          payer: string
          pickup_address: string
          pickup_instructions: string | null
          pickup_lat: number | null
          pickup_lng: number | null
          price: number
          qr_token: string
          recipient_name: string | null
          recipient_phone: string | null
          ref: string
          sender_id: string
          size: string
          status: string
          track_token: string
          updated_at: string
          vehicle_type: string
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          cancelled_at?: string | null
          code_attempts?: number
          created_at?: string
          declared_value?: number
          delivered_at?: string | null
          description: string
          distance_km?: number
          dropoff_address: string
          dropoff_instructions?: string | null
          dropoff_lat?: number | null
          dropoff_lng?: number | null
          fragile?: boolean
          handover_code?: string
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          payer?: string
          pickup_address: string
          pickup_instructions?: string | null
          pickup_lat?: number | null
          pickup_lng?: number | null
          price?: number
          qr_token?: string
          recipient_name?: string | null
          recipient_phone?: string | null
          ref?: string
          sender_id: string
          size?: string
          status?: string
          track_token?: string
          updated_at?: string
          vehicle_type?: string
          weight_kg?: number | null
        }
        Update: {
          cancelled_at?: string | null
          code_attempts?: number
          created_at?: string
          declared_value?: number
          delivered_at?: string | null
          description?: string
          distance_km?: number
          dropoff_address?: string
          dropoff_instructions?: string | null
          dropoff_lat?: number | null
          dropoff_lng?: number | null
          fragile?: boolean
          handover_code?: string
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          payer?: string
          pickup_address?: string
          pickup_instructions?: string | null
          pickup_lat?: number | null
          pickup_lng?: number | null
          price?: number
          qr_token?: string
          recipient_name?: string | null
          recipient_phone?: string | null
          ref?: string
          sender_id?: string
          size?: string
          status?: string
          track_token?: string
          updated_at?: string
          vehicle_type?: string
          weight_kg?: number | null
        }
        Relationships: []
      }
      payment_routes: {
        Row: {
          country: string
          enabled: boolean
          priority: number
          provider: string
        }
        ComputedFields: never
        Insert: {
          country: string
          enabled?: boolean
          priority?: number
          provider: string
        }
        Update: {
          country?: string
          enabled?: boolean
          priority?: number
          provider?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          escrow_id: string | null
          id: string
          metadata: Json | null
          order_id: string | null
          payer_id: string
          payment_method: string
          provider_reference: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          escrow_id?: string | null
          id?: string
          metadata?: Json | null
          order_id?: string | null
          payer_id: string
          payment_method: string
          provider_reference?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          escrow_id?: string | null
          id?: string
          metadata?: Json | null
          order_id?: string | null
          payer_id?: string
          payment_method?: string
          provider_reference?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_escrow_id_fkey"
            columns: ["escrow_id"]
            isOneToOne: false
            referencedRelation: "escrow_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      payout_methods: {
        Row: {
          created_at: string
          id: string
          method: string
          phone_enc: string
          phone_hash: string
          phone_masked: string
          usable_from: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          method: string
          phone_enc: string
          phone_hash: string
          phone_masked: string
          usable_from?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          method?: string
          phone_enc?: string
          phone_hash?: string
          phone_masked?: string
          usable_from?: string
          user_id?: string
        }
        Relationships: []
      }
      pending_checkouts: {
        Row: {
          common: NonNullable<Json>
          created_at: string
          id: string
          items: NonNullable<Json>
          result: Json | null
          status: string
          total: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          common?: NonNullable<Json>
          created_at?: string
          id?: string
          items: NonNullable<Json>
          result?: Json | null
          status?: string
          total: number
          user_id: string
        }
        Update: {
          common?: NonNullable<Json>
          created_at?: string
          id?: string
          items?: NonNullable<Json>
          result?: Json | null
          status?: string
          total?: number
          user_id?: string
        }
        Relationships: []
      }
      pickup_partner_applications: {
        Row: {
          address: string | null
          admin_notes: string | null
          business_type: string | null
          check_contract: boolean
          check_documents: boolean
          check_identity: boolean
          check_phone: boolean
          check_references: boolean
          check_site_visit: boolean
          check_training: boolean
          city: string | null
          commitments: NonNullable<Json>
          company_name: string | null
          country: string | null
          created_at: string
          decided_at: string | null
          decision_reason: string | null
          district: string | null
          documents: NonNullable<Json>
          email: string | null
          ground_floor_access: boolean | null
          has_cctv: boolean | null
          has_fire_extinguisher: boolean | null
          has_insurance: boolean | null
          has_internet: boolean | null
          has_secure_storage: boolean | null
          has_smartphone: boolean | null
          id: string
          info_request: string | null
          insurer_name: string | null
          landmark: string | null
          lat: number | null
          legal_form: string | null
          lng: number | null
          manager_id_number: string | null
          manager_id_type: string | null
          manager_name: string | null
          manager_role: string | null
          max_parcels: number | null
          motivation: string | null
          nif_number: string | null
          opening_hours: NonNullable<Json>
          parking_nearby: boolean | null
          payout_account: string | null
          payout_method: string | null
          phone: string | null
          pickup_point_id: string | null
          premises_status: string | null
          rccm_number: string | null
          reviewer_id: string | null
          site_visit_at: string | null
          site_visit_notes: string | null
          staff_count: number | null
          status: string
          storage_area_m2: number | null
          submitted_at: string | null
          updated_at: string
          user_id: string
          whatsapp: string | null
          year_founded: number | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          admin_notes?: string | null
          business_type?: string | null
          check_contract?: boolean
          check_documents?: boolean
          check_identity?: boolean
          check_phone?: boolean
          check_references?: boolean
          check_site_visit?: boolean
          check_training?: boolean
          city?: string | null
          commitments?: NonNullable<Json>
          company_name?: string | null
          country?: string | null
          created_at?: string
          decided_at?: string | null
          decision_reason?: string | null
          district?: string | null
          documents?: NonNullable<Json>
          email?: string | null
          ground_floor_access?: boolean | null
          has_cctv?: boolean | null
          has_fire_extinguisher?: boolean | null
          has_insurance?: boolean | null
          has_internet?: boolean | null
          has_secure_storage?: boolean | null
          has_smartphone?: boolean | null
          id?: string
          info_request?: string | null
          insurer_name?: string | null
          landmark?: string | null
          lat?: number | null
          legal_form?: string | null
          lng?: number | null
          manager_id_number?: string | null
          manager_id_type?: string | null
          manager_name?: string | null
          manager_role?: string | null
          max_parcels?: number | null
          motivation?: string | null
          nif_number?: string | null
          opening_hours?: NonNullable<Json>
          parking_nearby?: boolean | null
          payout_account?: string | null
          payout_method?: string | null
          phone?: string | null
          pickup_point_id?: string | null
          premises_status?: string | null
          rccm_number?: string | null
          reviewer_id?: string | null
          site_visit_at?: string | null
          site_visit_notes?: string | null
          staff_count?: number | null
          status?: string
          storage_area_m2?: number | null
          submitted_at?: string | null
          updated_at?: string
          user_id: string
          whatsapp?: string | null
          year_founded?: number | null
        }
        Update: {
          address?: string | null
          admin_notes?: string | null
          business_type?: string | null
          check_contract?: boolean
          check_documents?: boolean
          check_identity?: boolean
          check_phone?: boolean
          check_references?: boolean
          check_site_visit?: boolean
          check_training?: boolean
          city?: string | null
          commitments?: NonNullable<Json>
          company_name?: string | null
          country?: string | null
          created_at?: string
          decided_at?: string | null
          decision_reason?: string | null
          district?: string | null
          documents?: NonNullable<Json>
          email?: string | null
          ground_floor_access?: boolean | null
          has_cctv?: boolean | null
          has_fire_extinguisher?: boolean | null
          has_insurance?: boolean | null
          has_internet?: boolean | null
          has_secure_storage?: boolean | null
          has_smartphone?: boolean | null
          id?: string
          info_request?: string | null
          insurer_name?: string | null
          landmark?: string | null
          lat?: number | null
          legal_form?: string | null
          lng?: number | null
          manager_id_number?: string | null
          manager_id_type?: string | null
          manager_name?: string | null
          manager_role?: string | null
          max_parcels?: number | null
          motivation?: string | null
          nif_number?: string | null
          opening_hours?: NonNullable<Json>
          parking_nearby?: boolean | null
          payout_account?: string | null
          payout_method?: string | null
          phone?: string | null
          pickup_point_id?: string | null
          premises_status?: string | null
          rccm_number?: string | null
          reviewer_id?: string | null
          site_visit_at?: string | null
          site_visit_notes?: string | null
          staff_count?: number | null
          status?: string
          storage_area_m2?: number | null
          submitted_at?: string | null
          updated_at?: string
          user_id?: string
          whatsapp?: string | null
          year_founded?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pickup_partner_applications_pickup_point_id_fkey"
            columns: ["pickup_point_id"]
            isOneToOne: false
            referencedRelation: "pickup_points"
            referencedColumns: ["id"]
          },
        ]
      }
      pickup_points: {
        Row: {
          address: string
          city: string
          country: string
          created_at: string
          id: string
          is_active: boolean
          lat: number | null
          lng: number | null
          name: string
          opening_hours: string | null
          partner_id: string | null
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          address: string
          city: string
          country?: string
          created_at?: string
          id?: string
          is_active?: boolean
          lat?: number | null
          lng?: number | null
          name: string
          opening_hours?: string | null
          partner_id?: string | null
          phone?: string | null
        }
        Update: {
          address?: string
          city?: string
          country?: string
          created_at?: string
          id?: string
          is_active?: boolean
          lat?: number | null
          lng?: number | null
          name?: string
          opening_hours?: string | null
          partner_id?: string | null
          phone?: string | null
        }
        Relationships: []
      }
      plans: {
        Row: {
          ai_replies: number
          features: string[]
          id: string
          is_active: boolean
          kind: string
          max_listings: number | null
          name: string
          price_month: number
          sort: number
          tagline: string | null
        }
        ComputedFields: never
        Insert: {
          ai_replies?: number
          features?: string[]
          id: string
          is_active?: boolean
          kind?: string
          max_listings?: number | null
          name: string
          price_month?: number
          sort?: number
          tagline?: string | null
        }
        Update: {
          ai_replies?: number
          features?: string[]
          id?: string
          is_active?: boolean
          kind?: string
          max_listings?: number | null
          name?: string
          price_month?: number
          sort?: number
          tagline?: string | null
        }
        Relationships: []
      }
      platform_ai_settings: {
        Row: {
          assistant_name: string
          floating_button: boolean
          id: number
          instructions: string | null
          suggestions: string[]
          updated_at: string
          welcome: string
        }
        ComputedFields: never
        Insert: {
          assistant_name?: string
          floating_button?: boolean
          id?: number
          instructions?: string | null
          suggestions?: string[]
          updated_at?: string
          welcome?: string
        }
        Update: {
          assistant_name?: string
          floating_button?: boolean
          id?: number
          instructions?: string | null
          suggestions?: string[]
          updated_at?: string
          welcome?: string
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          description: string | null
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          description?: string | null
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      portfolio_items: {
        Row: {
          created_at: string
          description: string | null
          id: string
          link_url: string | null
          media_type: string
          media_url: string
          sort_order: number
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          link_url?: string | null
          media_type?: string
          media_url: string
          sort_order?: number
          title: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          link_url?: string | null
          media_type?: string
          media_url?: string
          sort_order?: number
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      pos_sales: {
        Row: {
          cashier_id: string
          created_at: string
          id: string
          items: NonNullable<Json>
          offline_id: string | null
          payment_method: string
          payment_ref: string | null
          receipt_code: string
          seller_id: string
          sold_at: string
          total: number
        }
        ComputedFields: never
        Insert: {
          cashier_id: string
          created_at?: string
          id?: string
          items: NonNullable<Json>
          offline_id?: string | null
          payment_method: string
          payment_ref?: string | null
          receipt_code: string
          seller_id: string
          sold_at?: string
          total: number
        }
        Update: {
          cashier_id?: string
          created_at?: string
          id?: string
          items?: NonNullable<Json>
          offline_id?: string | null
          payment_method?: string
          payment_ref?: string | null
          receipt_code?: string
          seller_id?: string
          sold_at?: string
          total?: number
        }
        Relationships: []
      }
      price_offers: {
        Row: {
          agreed_price: number | null
          buyer_id: string
          counter_price: number | null
          created_at: string
          expires_at: string
          id: string
          list_price: number
          message: string | null
          offered_price: number
          product_id: string
          quantity: number
          seller_id: string
          status: string
          updated_at: string
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          agreed_price?: number | null
          buyer_id: string
          counter_price?: number | null
          created_at?: string
          expires_at?: string
          id?: string
          list_price: number
          message?: string | null
          offered_price: number
          product_id: string
          quantity?: number
          seller_id: string
          status?: string
          updated_at?: string
          variant_id?: string | null
        }
        Update: {
          agreed_price?: number | null
          buyer_id?: string
          counter_price?: number | null
          created_at?: string
          expires_at?: string
          id?: string
          list_price?: number
          message?: string | null
          offered_price?: number
          product_id?: string
          quantity?: number
          seller_id?: string
          status?: string
          updated_at?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "price_offers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_offers_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      processing_register: {
        Row: {
          activity: string
          data_categories: string
          data_subjects: string
          id: string
          legal_basis: string
          purpose: string
          recipients: string
          retention: string
          security: string
          sort: number
          transfers: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activity: string
          data_categories: string
          data_subjects: string
          id: string
          legal_basis: string
          purpose: string
          recipients: string
          retention: string
          security?: string
          sort?: number
          transfers?: string
          updated_at?: string
        }
        Update: {
          activity?: string
          data_categories?: string
          data_subjects?: string
          id?: string
          legal_basis?: string
          purpose?: string
          recipients?: string
          retention?: string
          security?: string
          sort?: number
          transfers?: string
          updated_at?: string
        }
        Relationships: []
      }
      product_embeddings: {
        Row: {
          content_hash: string
          embedding: string
          product_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_hash: string
          embedding: string
          product_id: string
          updated_at?: string
        }
        Update: {
          content_hash?: string
          embedding?: string
          product_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_embeddings_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_price_tiers: {
        Row: {
          id: string
          min_qty: number
          product_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          min_qty: number
          product_id: string
          unit_price: number
        }
        Update: {
          id?: string
          min_qty?: number
          product_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_price_tiers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_subscriptions: {
        Row: {
          address_id: string | null
          buyer_id: string
          created_at: string
          every_days: number
          fulfillment_method: string
          id: string
          last_error: string | null
          last_order_id: string | null
          next_at: string
          product_id: string
          quantity: number
          status: string
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          address_id?: string | null
          buyer_id: string
          created_at?: string
          every_days: number
          fulfillment_method?: string
          id?: string
          last_error?: string | null
          last_order_id?: string | null
          next_at: string
          product_id: string
          quantity: number
          status?: string
          variant_id?: string | null
        }
        Update: {
          address_id?: string | null
          buyer_id?: string
          created_at?: string
          every_days?: number
          fulfillment_method?: string
          id?: string
          last_error?: string | null
          last_order_id?: string | null
          next_at?: string
          product_id?: string
          quantity?: number
          status?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_subscriptions_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          label: string
          options: NonNullable<Json>
          price: number | null
          product_id: string
          sku: string | null
          sort_order: number
          stock: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          label: string
          options?: NonNullable<Json>
          price?: number | null
          product_id: string
          sku?: string | null
          sort_order?: number
          stock?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string
          options?: NonNullable<Json>
          price?: number | null
          product_id?: string
          sku?: string | null
          sort_order?: number
          stock?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_views: {
        Row: {
          id: number
          product_id: string
          session_id: string | null
          user_id: string | null
          viewed_at: string
        }
        ComputedFields: never
        Insert: {
          id?: never
          product_id: string
          session_id?: string | null
          user_id?: string | null
          viewed_at?: string
        }
        Update: {
          id?: never
          product_id?: string
          session_id?: string | null
          user_id?: string | null
          viewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_views_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          audio_url: string | null
          category_id: string | null
          condition: string
          country: string
          created_at: string
          deleted_at: string | null
          description: string | null
          featured_until: string | null
          has_variants: boolean
          id: string
          images: string[] | null
          is_active: boolean | null
          is_featured: boolean
          location: string | null
          menu_section: string | null
          min_order_qty: number
          prep_minutes: number | null
          price: number
          seller_id: string
          ship_size: string | null
          stock: number | null
          title: string
          updated_at: string
          visual_vec: string | null
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          audio_url?: string | null
          category_id?: string | null
          condition?: string
          country?: string
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          featured_until?: string | null
          has_variants?: boolean
          id?: string
          images?: string[] | null
          is_active?: boolean | null
          is_featured?: boolean
          location?: string | null
          menu_section?: string | null
          min_order_qty?: number
          prep_minutes?: number | null
          price: number
          seller_id: string
          ship_size?: string | null
          stock?: number | null
          title: string
          updated_at?: string
          visual_vec?: string | null
          weight_kg?: number | null
        }
        Update: {
          audio_url?: string | null
          category_id?: string | null
          condition?: string
          country?: string
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          featured_until?: string | null
          has_variants?: boolean
          id?: string
          images?: string[] | null
          is_active?: boolean | null
          is_featured?: boolean
          location?: string | null
          menu_section?: string | null
          min_order_qty?: number
          prep_minutes?: number | null
          price?: number
          seller_id?: string
          ship_size?: string | null
          stock?: number | null
          title?: string
          updated_at?: string
          visual_vec?: string | null
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          created_at: string
          full_name: string | null
          id: string
          is_verified: boolean | null
          lat: number | null
          lng: number | null
          location: string | null
          phone: string | null
          provider: string | null
          provider_id: string | null
          suspended_until: string | null
          suspension_kind: string | null
          updated_at: string
          user_id: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          is_verified?: boolean | null
          lat?: number | null
          lng?: number | null
          location?: string | null
          phone?: string | null
          provider?: string | null
          provider_id?: string | null
          suspended_until?: string | null
          suspension_kind?: string | null
          updated_at?: string
          user_id: string
          username?: string | null
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          is_verified?: boolean | null
          lat?: number | null
          lng?: number | null
          location?: string | null
          phone?: string | null
          provider?: string | null
          provider_id?: string | null
          suspended_until?: string | null
          suspension_kind?: string | null
          updated_at?: string
          user_id?: string
          username?: string | null
        }
        Relationships: []
      }
      promo_codes: {
        Row: {
          budget: number | null
          code: string
          created_at: string
          description: string | null
          discount_type: string
          discount_value: number
          expires_at: string
          first_ride_only: boolean
          id: string
          is_active: boolean | null
          max_discount: number | null
          max_uses: number | null
          min_order_amount: number | null
          per_user_limit: number | null
          scope: string
          seller_id: string | null
          spent: number
          used_count: number
        }
        ComputedFields: never
        Insert: {
          budget?: number | null
          code: string
          created_at?: string
          description?: string | null
          discount_type?: string
          discount_value?: number
          expires_at: string
          first_ride_only?: boolean
          id?: string
          is_active?: boolean | null
          max_discount?: number | null
          max_uses?: number | null
          min_order_amount?: number | null
          per_user_limit?: number | null
          scope?: string
          seller_id?: string | null
          spent?: number
          used_count?: number
        }
        Update: {
          budget?: number | null
          code?: string
          created_at?: string
          description?: string | null
          discount_type?: string
          discount_value?: number
          expires_at?: string
          first_ride_only?: boolean
          id?: string
          is_active?: boolean | null
          max_discount?: number | null
          max_uses?: number | null
          min_order_amount?: number | null
          per_user_limit?: number | null
          scope?: string
          seller_id?: string | null
          spent?: number
          used_count?: number
        }
        Relationships: []
      }
      promo_redemptions: {
        Row: {
          amount: number
          created_at: string
          id: string
          promo_id: string
          reference_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          promo_id: string
          reference_id?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          promo_id?: string
          reference_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "promo_redemptions_promo_id_fkey"
            columns: ["promo_id"]
            isOneToOne: false
            referencedRelation: "promo_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      promotions: {
        Row: {
          created_at: string
          discount_type: string | null
          discount_value: number | null
          end_date: string
          event_tag: string | null
          id: string
          is_active: boolean | null
          min_quantity: number | null
          name: string
          start_date: string
          target_id: string | null
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discount_type?: string | null
          discount_value?: number | null
          end_date: string
          event_tag?: string | null
          id?: string
          is_active?: boolean | null
          min_quantity?: number | null
          name: string
          start_date?: string
          target_id?: string | null
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          discount_type?: string | null
          discount_value?: number | null
          end_date?: string
          event_tag?: string | null
          id?: string
          is_active?: boolean | null
          min_quantity?: number | null
          name?: string
          start_date?: string
          target_id?: string | null
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      provider_availability: {
        Row: {
          end_time: string
          id: string
          provider_id: string
          slot_minutes: number
          start_time: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          end_time: string
          id?: string
          provider_id: string
          slot_minutes?: number
          start_time: string
          weekday: number
        }
        Update: {
          end_time?: string
          id?: string
          provider_id?: string
          slot_minutes?: number
          start_time?: string
          weekday?: number
        }
        Relationships: []
      }
      provider_invoices: {
        Row: {
          client_address: string | null
          client_email: string | null
          client_id: string | null
          client_name: string
          client_phone: string | null
          created_at: string
          discount: number
          due_date: string | null
          id: string
          issued_at: string
          items: NonNullable<Json>
          notes: string | null
          number: string | null
          order_id: string | null
          paid_at: string | null
          payment_method: string | null
          provider_id: string
          quote_id: string | null
          status: string
          subtotal: number
          total: number
          updated_at: string
          vat_amount: number
          vat_rate: number
        }
        ComputedFields: never
        Insert: {
          client_address?: string | null
          client_email?: string | null
          client_id?: string | null
          client_name: string
          client_phone?: string | null
          created_at?: string
          discount?: number
          due_date?: string | null
          id?: string
          issued_at?: string
          items: NonNullable<Json>
          notes?: string | null
          number?: string | null
          order_id?: string | null
          paid_at?: string | null
          payment_method?: string | null
          provider_id: string
          quote_id?: string | null
          status?: string
          subtotal?: number
          total?: number
          updated_at?: string
          vat_amount?: number
          vat_rate?: number
        }
        Update: {
          client_address?: string | null
          client_email?: string | null
          client_id?: string | null
          client_name?: string
          client_phone?: string | null
          created_at?: string
          discount?: number
          due_date?: string | null
          id?: string
          issued_at?: string
          items?: NonNullable<Json>
          notes?: string | null
          number?: string | null
          order_id?: string | null
          paid_at?: string | null
          payment_method?: string | null
          provider_id?: string
          quote_id?: string | null
          status?: string
          subtotal?: number
          total?: number
          updated_at?: string
          vat_amount?: number
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "provider_invoices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_invoices_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_payments: {
        Row: {
          amount: number
          charge_amount: number
          charge_currency: string
          checkout_id: string | null
          country: string | null
          created_at: string
          credited_at: string | null
          external_id: string | null
          id: string
          provider: string
          return_path: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          charge_amount: number
          charge_currency: string
          checkout_id?: string | null
          country?: string | null
          created_at?: string
          credited_at?: string | null
          external_id?: string | null
          id?: string
          provider: string
          return_path?: string | null
          status?: string
          user_id: string
        }
        Update: {
          amount?: number
          charge_amount?: number
          charge_currency?: string
          checkout_id?: string | null
          country?: string | null
          created_at?: string
          credited_at?: string | null
          external_id?: string | null
          id?: string
          provider?: string
          return_path?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      provider_profiles: {
        Row: {
          about: string | null
          accepts_urgent: boolean
          calendar_token: string | null
          certifications: NonNullable<Json>
          city: string | null
          country: string
          cover_url: string | null
          headline: string | null
          is_available: boolean
          languages: string[]
          lat: number | null
          lng: number | null
          response_hours: number
          service_areas: string[]
          tax_number: string | null
          travel_fee: number | null
          travels: boolean
          updated_at: string
          user_id: string
          years_experience: number | null
        }
        ComputedFields: never
        Insert: {
          about?: string | null
          accepts_urgent?: boolean
          calendar_token?: string | null
          certifications?: NonNullable<Json>
          city?: string | null
          country?: string
          cover_url?: string | null
          headline?: string | null
          is_available?: boolean
          languages?: string[]
          lat?: number | null
          lng?: number | null
          response_hours?: number
          service_areas?: string[]
          tax_number?: string | null
          travel_fee?: number | null
          travels?: boolean
          updated_at?: string
          user_id: string
          years_experience?: number | null
        }
        Update: {
          about?: string | null
          accepts_urgent?: boolean
          calendar_token?: string | null
          certifications?: NonNullable<Json>
          city?: string | null
          country?: string
          cover_url?: string | null
          headline?: string | null
          is_available?: boolean
          languages?: string[]
          lat?: number | null
          lng?: number | null
          response_hours?: number
          service_areas?: string[]
          tax_number?: string | null
          travel_fee?: number | null
          travels?: boolean
          updated_at?: string
          user_id?: string
          years_experience?: number | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      quotes: {
        Row: {
          client_id: string
          created_at: string
          duration_days: number | null
          id: string
          items: NonNullable<Json>
          location: string | null
          notes: string | null
          on_site: boolean
          order_id: string | null
          provider_id: string
          request_id: string | null
          service_id: string | null
          start_date: string | null
          status: string
          terms: string | null
          terms_accepted_at: string | null
          title: string
          total: number
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          duration_days?: number | null
          id?: string
          items: NonNullable<Json>
          location?: string | null
          notes?: string | null
          on_site?: boolean
          order_id?: string | null
          provider_id: string
          request_id?: string | null
          service_id?: string | null
          start_date?: string | null
          status?: string
          terms?: string | null
          terms_accepted_at?: string | null
          title: string
          total: number
          valid_until?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          duration_days?: number | null
          id?: string
          items?: NonNullable<Json>
          location?: string | null
          notes?: string | null
          on_site?: boolean
          order_id?: string | null
          provider_id?: string
          request_id?: string | null
          service_id?: string | null
          start_date?: string | null
          status?: string
          terms?: string | null
          terms_accepted_at?: string | null
          title?: string
          total?: number
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "quotes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "service_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limits: {
        Row: {
          hits: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          hits?: number
          key: string
          window_start: string
        }
        Update: {
          hits?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      re_agencies: {
        Row: {
          address: string | null
          city: string
          country: string
          cover_url: string | null
          created_at: string
          description: string | null
          id: string
          license_number: string | null
          logo_url: string | null
          name: string
          opening_hours: string | null
          owner_id: string
          review_note: string | null
          services: string[]
          slug: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city: string
          country?: string
          cover_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          license_number?: string | null
          logo_url?: string | null
          name: string
          opening_hours?: string | null
          owner_id: string
          review_note?: string | null
          services?: string[]
          slug: string
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string
          country?: string
          cover_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          license_number?: string | null
          logo_url?: string | null
          name?: string
          opening_hours?: string | null
          owner_id?: string
          review_note?: string | null
          services?: string[]
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      re_agency_invites: {
        Row: {
          agency_id: string
          code: string
          created_at: string
          expires_at: string
          role: string
          used_at: string | null
          used_by: string | null
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          code: string
          created_at?: string
          expires_at?: string
          role?: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          agency_id?: string
          code?: string
          created_at?: string
          expires_at?: string
          role?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "re_agency_invites_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "re_agencies"
            referencedColumns: ["id"]
          },
        ]
      }
      re_agency_members: {
        Row: {
          agency_id: string
          joined_at: string
          role: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          joined_at?: string
          role?: string
          status?: string
          user_id: string
        }
        Update: {
          agency_id?: string
          joined_at?: string
          role?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "re_agency_members_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "re_agencies"
            referencedColumns: ["id"]
          },
        ]
      }
      re_alerts: {
        Row: {
          active: boolean
          created_at: string
          criteria: NonNullable<Json>
          id: string
          last_checked_at: string
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          criteria?: NonNullable<Json>
          id?: string
          last_checked_at?: string
          name: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          criteria?: NonNullable<Json>
          id?: string
          last_checked_at?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      re_applications: {
        Row: {
          applicant_id: string
          created_at: string
          decided_at: string | null
          end_date: string | null
          host_id: string
          host_note: string | null
          id: string
          kind: string
          listing_id: string
          message: string | null
          occupants: number | null
          offer_amount: number | null
          profession: string | null
          start_date: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          applicant_id: string
          created_at?: string
          decided_at?: string | null
          end_date?: string | null
          host_id: string
          host_note?: string | null
          id?: string
          kind: string
          listing_id: string
          message?: string | null
          occupants?: number | null
          offer_amount?: number | null
          profession?: string | null
          start_date?: string | null
          status?: string
        }
        Update: {
          applicant_id?: string
          created_at?: string
          decided_at?: string | null
          end_date?: string | null
          host_id?: string
          host_note?: string | null
          id?: string
          kind?: string
          listing_id?: string
          message?: string | null
          occupants?: number | null
          offer_amount?: number | null
          profession?: string | null
          start_date?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "re_applications_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "re_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      re_deals: {
        Row: {
          advance_amount: number
          advance_months: number
          agency_id: string | null
          application_id: string | null
          commission_pct: number
          created_at: string
          deposit_amount: number
          deposit_held: number
          deposit_withheld: number | null
          dispute_reason: string | null
          end_date: string | null
          ended_at: string | null
          escrow_held: number
          fee_amount: number
          host_done: boolean
          host_id: string
          id: string
          keys_at: string | null
          kind: string
          listing_id: string
          monthly_rent: number
          next_rent_due: string | null
          notice_end_date: string | null
          paid_at: string | null
          ref: string
          reminded_for: string | null
          resolution: string | null
          sale_deposit: number
          sale_price: number
          start_date: string
          status: string
          stay_amount: number
          tenant_done: boolean
          tenant_id: string
          updated_at: string
          withheld_reason: string | null
          _re_settle_entry: undefined | null
        }
        ComputedFields: "_re_settle_entry"
        Insert: {
          advance_amount?: number
          advance_months?: number
          agency_id?: string | null
          application_id?: string | null
          commission_pct?: number
          created_at?: string
          deposit_amount?: number
          deposit_held?: number
          deposit_withheld?: number | null
          dispute_reason?: string | null
          end_date?: string | null
          ended_at?: string | null
          escrow_held?: number
          fee_amount?: number
          host_done?: boolean
          host_id: string
          id?: string
          keys_at?: string | null
          kind: string
          listing_id: string
          monthly_rent?: number
          next_rent_due?: string | null
          notice_end_date?: string | null
          paid_at?: string | null
          ref?: string
          reminded_for?: string | null
          resolution?: string | null
          sale_deposit?: number
          sale_price?: number
          start_date: string
          status?: string
          stay_amount?: number
          tenant_done?: boolean
          tenant_id: string
          updated_at?: string
          withheld_reason?: string | null
        }
        Update: {
          advance_amount?: number
          advance_months?: number
          agency_id?: string | null
          application_id?: string | null
          commission_pct?: number
          created_at?: string
          deposit_amount?: number
          deposit_held?: number
          deposit_withheld?: number | null
          dispute_reason?: string | null
          end_date?: string | null
          ended_at?: string | null
          escrow_held?: number
          fee_amount?: number
          host_done?: boolean
          host_id?: string
          id?: string
          keys_at?: string | null
          kind?: string
          listing_id?: string
          monthly_rent?: number
          next_rent_due?: string | null
          notice_end_date?: string | null
          paid_at?: string | null
          ref?: string
          reminded_for?: string | null
          resolution?: string | null
          sale_deposit?: number
          sale_price?: number
          start_date?: string
          status?: string
          stay_amount?: number
          tenant_done?: boolean
          tenant_id?: string
          updated_at?: string
          withheld_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "re_deals_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "re_agencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "re_deals_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "re_applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "re_deals_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "re_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      re_documents: {
        Row: {
          created_at: string
          doc_type: string
          file_path: string
          id: string
          listing_id: string
          owner_id: string
          review_note: string | null
          reviewed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          doc_type: string
          file_path: string
          id?: string
          listing_id: string
          owner_id: string
          review_note?: string | null
          reviewed_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          doc_type?: string
          file_path?: string
          id?: string
          listing_id?: string
          owner_id?: string
          review_note?: string | null
          reviewed_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "re_documents_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "re_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      re_favorites: {
        Row: {
          created_at: string
          listing_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          listing_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          listing_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "re_favorites_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "re_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      re_inspections: {
        Row: {
          created_at: string
          deal_id: string
          id: string
          keys_count: number | null
          made_by: string | null
          meters: NonNullable<Json>
          phase: string
          photos: string[]
          remarks: string | null
          rooms: NonNullable<Json>
          tenant_at: string | null
          tenant_note: string | null
          tenant_ok: boolean | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deal_id: string
          id?: string
          keys_count?: number | null
          made_by?: string | null
          meters?: NonNullable<Json>
          phase: string
          photos?: string[]
          remarks?: string | null
          rooms?: NonNullable<Json>
          tenant_at?: string | null
          tenant_note?: string | null
          tenant_ok?: boolean | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          deal_id?: string
          id?: string
          keys_count?: number | null
          made_by?: string | null
          meters?: NonNullable<Json>
          phase?: string
          photos?: string[]
          remarks?: string | null
          rooms?: NonNullable<Json>
          tenant_at?: string | null
          tenant_note?: string | null
          tenant_ok?: boolean | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "re_inspections_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "re_deals"
            referencedColumns: ["id"]
          },
        ]
      }
      re_listings: {
        Row: {
          advance_months: number
          agency_fee: number
          agency_id: string | null
          agent_id: string | null
          amenities: string[]
          available_from: string | null
          bathrooms: number | null
          bedrooms: number | null
          boosted_until: string | null
          charges_monthly: number
          city: string
          condition: string
          contacts: number
          country: string
          created_at: string
          deposit_months: number
          description: string
          district: string
          docs_verified: boolean
          expires_at: string | null
          floor: number | null
          floor_plan_url: string | null
          furnished: string
          id: string
          land_m2: number | null
          landmark: string | null
          lat: number | null
          lng: number | null
          max_guests: number | null
          min_stay_nights: number | null
          negotiable: boolean
          owner_id: string
          photos: string[]
          price: number
          price_period: string
          property_type: string
          published_at: string | null
          ref: string
          review_note: string | null
          rooms: number | null
          status: string
          surface_m2: number | null
          title: string
          title_document: string | null
          total_floors: number | null
          transaction: string
          updated_at: string
          video_url: string | null
          views: number
          year_built: number | null
          _re_card: Json | null
          _re_payee: string | null
        }
        ComputedFields: "_re_card" | "_re_payee"
        Insert: {
          advance_months?: number
          agency_fee?: number
          agency_id?: string | null
          agent_id?: string | null
          amenities?: string[]
          available_from?: string | null
          bathrooms?: number | null
          bedrooms?: number | null
          boosted_until?: string | null
          charges_monthly?: number
          city: string
          condition?: string
          contacts?: number
          country?: string
          created_at?: string
          deposit_months?: number
          description: string
          district: string
          docs_verified?: boolean
          expires_at?: string | null
          floor?: number | null
          floor_plan_url?: string | null
          furnished?: string
          id?: string
          land_m2?: number | null
          landmark?: string | null
          lat?: number | null
          lng?: number | null
          max_guests?: number | null
          min_stay_nights?: number | null
          negotiable?: boolean
          owner_id: string
          photos?: string[]
          price: number
          price_period?: string
          property_type: string
          published_at?: string | null
          ref?: string
          review_note?: string | null
          rooms?: number | null
          status?: string
          surface_m2?: number | null
          title: string
          title_document?: string | null
          total_floors?: number | null
          transaction: string
          updated_at?: string
          video_url?: string | null
          views?: number
          year_built?: number | null
        }
        Update: {
          advance_months?: number
          agency_fee?: number
          agency_id?: string | null
          agent_id?: string | null
          amenities?: string[]
          available_from?: string | null
          bathrooms?: number | null
          bedrooms?: number | null
          boosted_until?: string | null
          charges_monthly?: number
          city?: string
          condition?: string
          contacts?: number
          country?: string
          created_at?: string
          deposit_months?: number
          description?: string
          district?: string
          docs_verified?: boolean
          expires_at?: string | null
          floor?: number | null
          floor_plan_url?: string | null
          furnished?: string
          id?: string
          land_m2?: number | null
          landmark?: string | null
          lat?: number | null
          lng?: number | null
          max_guests?: number | null
          min_stay_nights?: number | null
          negotiable?: boolean
          owner_id?: string
          photos?: string[]
          price?: number
          price_period?: string
          property_type?: string
          published_at?: string | null
          ref?: string
          review_note?: string | null
          rooms?: number | null
          status?: string
          surface_m2?: number | null
          title?: string
          title_document?: string | null
          total_floors?: number | null
          transaction?: string
          updated_at?: string
          video_url?: string | null
          views?: number
          year_built?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "re_listings_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "re_agencies"
            referencedColumns: ["id"]
          },
        ]
      }
      re_rent_payments: {
        Row: {
          amount: number
          commission: number
          deal_id: string
          id: string
          paid_at: string
          paid_by: string | null
          period: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          commission?: number
          deal_id: string
          id?: string
          paid_at?: string
          paid_by?: string | null
          period: string
        }
        Update: {
          amount?: number
          commission?: number
          deal_id?: string
          id?: string
          paid_at?: string
          paid_by?: string | null
          period?: string
        }
        Relationships: [
          {
            foreignKeyName: "re_rent_payments_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "re_deals"
            referencedColumns: ["id"]
          },
        ]
      }
      re_visits: {
        Row: {
          at: string
          created_at: string
          host_id: string
          host_note: string | null
          id: string
          listing_id: string
          mode: string
          note: string | null
          proposed_at: string | null
          status: string
          updated_at: string
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          at: string
          created_at?: string
          host_id: string
          host_note?: string | null
          id?: string
          listing_id: string
          mode?: string
          note?: string | null
          proposed_at?: string | null
          status?: string
          updated_at?: string
          visitor_id: string
        }
        Update: {
          at?: string
          created_at?: string
          host_id?: string
          host_note?: string | null
          id?: string
          listing_id?: string
          mode?: string
          note?: string | null
          proposed_at?: string | null
          status?: string
          updated_at?: string
          visitor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "re_visits_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "re_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      reconciliation_reports: {
        Row: {
          id: number
          issues: NonNullable<Json>
          ok: boolean
          run_at: string
          totals: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: never
          issues: NonNullable<Json>
          ok: boolean
          run_at?: string
          totals: NonNullable<Json>
        }
        Update: {
          id?: never
          issues?: NonNullable<Json>
          ok?: boolean
          run_at?: string
          totals?: NonNullable<Json>
        }
        Relationships: []
      }
      recruiter_templates: {
        Row: {
          body: string
          created_at: string
          id: string
          kind: string
          name: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          kind?: string
          name: string
          owner_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          kind?: string
          name?: string
          owner_id?: string
        }
        Relationships: []
      }
      referral_codes: {
        Row: {
          code: string
          created_at: string
          id: string
          user_id: string
          uses_count: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          user_id: string
          uses_count?: number
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          user_id?: string
          uses_count?: number
        }
        Relationships: []
      }
      referral_rewards: {
        Row: {
          created_at: string
          id: string
          referred_id: string
          referred_reward: number
          referrer_id: string
          referrer_reward: number
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          referred_id: string
          referred_reward?: number
          referrer_id: string
          referrer_reward?: number
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          referred_id?: string
          referred_reward?: number
          referrer_id?: string
          referrer_reward?: number
          status?: string
        }
        Relationships: []
      }
      reminder_log: {
        Row: {
          kind: string
          ref: string
          sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          kind: string
          ref?: string
          sent_at?: string
          user_id: string
        }
        Update: {
          kind?: string
          ref?: string
          sent_at?: string
          user_id?: string
        }
        Relationships: []
      }
      reports: {
        Row: {
          admin_notes: string | null
          created_at: string
          description: string | null
          id: string
          reason: string
          reporter_id: string
          status: string
          target_id: string
          target_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          created_at?: string
          description?: string | null
          id?: string
          reason: string
          reporter_id: string
          status?: string
          target_id: string
          target_type: string
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          created_at?: string
          description?: string | null
          id?: string
          reason?: string
          reporter_id?: string
          status?: string
          target_id?: string
          target_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      return_requests: {
        Row: {
          amount: number
          buyer_id: string
          created_at: string
          details: string | null
          id: string
          order_id: string
          photos: string[]
          reason: string
          seller_id: string
          seller_note: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          buyer_id: string
          created_at?: string
          details?: string | null
          id?: string
          order_id: string
          photos?: string[]
          reason: string
          seller_id: string
          seller_note?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          buyer_id?: string
          created_at?: string
          details?: string | null
          id?: string
          order_id?: string
          photos?: string[]
          reason?: string
          seller_id?: string
          seller_note?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "return_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          is_verified: boolean | null
          order_id: string | null
          photos: string[]
          product_id: string | null
          rating: number
          response: string | null
          reviewed_user_id: string | null
          reviewer_id: string
          service_id: string | null
          target: string
          updated_at: string
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          is_verified?: boolean | null
          order_id?: string | null
          photos?: string[]
          product_id?: string | null
          rating: number
          response?: string | null
          reviewed_user_id?: string | null
          reviewer_id: string
          service_id?: string | null
          target?: string
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          is_verified?: boolean | null
          order_id?: string | null
          photos?: string[]
          product_id?: string | null
          rating?: number
          response?: string | null
          reviewed_user_id?: string | null
          reviewer_id?: string
          service_id?: string | null
          target?: string
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reviews_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      role_conflicts: {
        Row: {
          reason: string
          role_a: Database["public"]["Enums"]["app_role"]
          role_b: Database["public"]["Enums"]["app_role"]
        }
        ComputedFields: never
        Insert: {
          reason: string
          role_a: Database["public"]["Enums"]["app_role"]
          role_b: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          reason?: string
          role_a?: Database["public"]["Enums"]["app_role"]
          role_b?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      sanctions: {
        Row: {
          created_at: string
          created_by: string
          days: number | null
          id: string
          kind: string
          note: string | null
          user_id: string
          violation_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          days?: number | null
          id?: string
          kind: string
          note?: string | null
          user_id: string
          violation_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          days?: number | null
          id?: string
          kind?: string
          note?: string | null
          user_id?: string
          violation_id?: string | null
        }
        Relationships: []
      }
      saved_candidates: {
        Row: {
          candidate_id: string
          created_at: string
          employer_id: string
          note: string | null
          tags: string[]
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          created_at?: string
          employer_id: string
          note?: string | null
          tags?: string[]
        }
        Update: {
          candidate_id?: string
          created_at?: string
          employer_id?: string
          note?: string | null
          tags?: string[]
        }
        Relationships: []
      }
      saved_jobs: {
        Row: {
          created_at: string
          job_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          job_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          job_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_jobs_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_searches: {
        Row: {
          alert: boolean
          created_at: string
          id: string
          kind: string
          last_checked_at: string
          query: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          alert?: boolean
          created_at?: string
          id?: string
          kind?: string
          last_checked_at?: string
          query: string
          user_id: string
        }
        Update: {
          alert?: boolean
          created_at?: string
          id?: string
          kind?: string
          last_checked_at?: string
          query?: string
          user_id?: string
        }
        Relationships: []
      }
      savings_goals: {
        Row: {
          address_id: string | null
          autopay: boolean
          buyer_fee: number
          created_at: string
          deadline: string | null
          decided_at: string | null
          id: string
          installment_amount: number | null
          installments: number | null
          interval_days: number | null
          last_reminded_at: string | null
          next_due_date: string | null
          order_id: string | null
          plan: string
          product_id: string | null
          quantity: number
          refused_reason: string | null
          reserved_qty: number
          saved_amount: number
          seller_decision: string | null
          seller_id: string | null
          shipping_address: string | null
          status: string
          target_amount: number
          title: string
          user_id: string
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          address_id?: string | null
          autopay?: boolean
          buyer_fee?: number
          created_at?: string
          deadline?: string | null
          decided_at?: string | null
          id?: string
          installment_amount?: number | null
          installments?: number | null
          interval_days?: number | null
          last_reminded_at?: string | null
          next_due_date?: string | null
          order_id?: string | null
          plan?: string
          product_id?: string | null
          quantity?: number
          refused_reason?: string | null
          reserved_qty?: number
          saved_amount?: number
          seller_decision?: string | null
          seller_id?: string | null
          shipping_address?: string | null
          status?: string
          target_amount: number
          title: string
          user_id: string
          variant_id?: string | null
        }
        Update: {
          address_id?: string | null
          autopay?: boolean
          buyer_fee?: number
          created_at?: string
          deadline?: string | null
          decided_at?: string | null
          id?: string
          installment_amount?: number | null
          installments?: number | null
          interval_days?: number | null
          last_reminded_at?: string | null
          next_due_date?: string | null
          order_id?: string | null
          plan?: string
          product_id?: string | null
          quantity?: number
          refused_reason?: string | null
          reserved_qty?: number
          saved_amount?: number
          seller_decision?: string | null
          seller_id?: string | null
          shipping_address?: string | null
          status?: string
          target_amount?: number
          title?: string
          user_id?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "savings_goals_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "savings_goals_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "savings_goals_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      search_synonyms: {
        Row: {
          id: number
          key: string | null
          lang: string
          means: string
          term: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          id?: number
          key?: never
          lang: string
          means: string
          term: string
          verified?: boolean
        }
        Update: {
          id?: number
          key?: never
          lang?: string
          means?: string
          term?: string
          verified?: boolean
        }
        Relationships: []
      }
      secret_rotation: {
        Row: {
          last_rotated: string
          location: string
          max_age_days: number
          name: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          last_rotated?: string
          location: string
          max_age_days?: number
          name: string
          notes?: string | null
        }
        Update: {
          last_rotated?: string
          location?: string
          max_age_days?: number
          name?: string
          notes?: string | null
        }
        Relationships: []
      }
      security_audit_log: {
        Row: {
          action: string
          admin_email: string | null
          admin_id: string
          created_at: string
          finding_id: string
          finding_title: string | null
          id: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_email?: string | null
          admin_id?: string
          created_at?: string
          finding_id: string
          finding_title?: string | null
          id?: string
          notes?: string | null
        }
        Update: {
          action?: string
          admin_email?: string | null
          admin_id?: string
          created_at?: string
          finding_id?: string
          finding_title?: string | null
          id?: string
          notes?: string | null
        }
        Relationships: []
      }
      security_events: {
        Row: {
          created_at: string
          detail: NonNullable<Json>
          id: number
          kind: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: NonNullable<Json>
          id?: number
          kind: string
          user_id: string
        }
        Update: {
          created_at?: string
          detail?: NonNullable<Json>
          id?: number
          kind?: string
          user_id?: string
        }
        Relationships: []
      }
      service_milestones: {
        Row: {
          completed_at: string | null
          created_at: string
          description: string | null
          due_date: string | null
          id: string
          order_id: string
          order_index: number
          status: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          order_id: string
          order_index?: number
          status?: string | null
          title: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          order_id?: string
          order_index?: number
          status?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_milestones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      service_packages: {
        Row: {
          created_at: string
          delivery_days: number
          description: string | null
          features: string[]
          id: string
          is_active: boolean
          name: string
          price: number
          revisions: number
          service_id: string
          tier: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivery_days?: number
          description?: string | null
          features?: string[]
          id?: string
          is_active?: boolean
          name: string
          price: number
          revisions?: number
          service_id: string
          tier: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          delivery_days?: number
          description?: string | null
          features?: string[]
          id?: string
          is_active?: boolean
          name?: string
          price?: number
          revisions?: number
          service_id?: string
          tier?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_packages_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      service_requests: {
        Row: {
          budget: number | null
          client_id: string
          conversation_id: string | null
          created_at: string
          details: string
          id: string
          location: string | null
          on_site: boolean
          preferred_date: string | null
          provider_id: string
          quote_id: string | null
          service_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          budget?: number | null
          client_id: string
          conversation_id?: string | null
          created_at?: string
          details: string
          id?: string
          location?: string | null
          on_site?: boolean
          preferred_date?: string | null
          provider_id: string
          quote_id?: string | null
          service_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          budget?: number | null
          client_id?: string
          conversation_id?: string | null
          created_at?: string
          details?: string
          id?: string
          location?: string | null
          on_site?: boolean
          preferred_date?: string | null
          provider_id?: string
          quote_id?: string | null
          service_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_requests_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          attrs: NonNullable<Json>
          audio_url: string | null
          capacity: number | null
          category_id: string | null
          created_at: string
          delivery_days: number | null
          description: string | null
          featured_until: string | null
          id: string
          images: string[] | null
          is_active: boolean | null
          is_featured: boolean
          kind: string
          price: number | null
          price_type: string | null
          provider_id: string
          title: string
          units: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attrs?: NonNullable<Json>
          audio_url?: string | null
          capacity?: number | null
          category_id?: string | null
          created_at?: string
          delivery_days?: number | null
          description?: string | null
          featured_until?: string | null
          id?: string
          images?: string[] | null
          is_active?: boolean | null
          is_featured?: boolean
          kind?: string
          price?: number | null
          price_type?: string | null
          provider_id: string
          title: string
          units?: number
          updated_at?: string
        }
        Update: {
          attrs?: NonNullable<Json>
          audio_url?: string | null
          capacity?: number | null
          category_id?: string | null
          created_at?: string
          delivery_days?: number | null
          description?: string | null
          featured_until?: string | null
          id?: string
          images?: string[] | null
          is_active?: boolean | null
          is_featured?: boolean
          kind?: string
          price?: number | null
          price_type?: string | null
          provider_id?: string
          title?: string
          units?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "services_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      session_scan: {
        Row: {
          ip_head: string | null
          seen_at: string
          session_id: string
          ua_label: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          ip_head?: string | null
          seen_at?: string
          session_id: string
          ua_label?: string | null
          user_id?: string | null
        }
        Update: {
          ip_head?: string | null
          seen_at?: string
          session_id?: string
          ua_label?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      shipping_labels: {
        Row: {
          buyer_id: string
          created_at: string
          delivery_address: string | null
          delivery_instructions: string | null
          delivery_request_id: string | null
          id: string
          label_status: string
          order_id: string
          pickup_address: string | null
          pickup_instructions: string | null
          qr_token: string
          scanned_at: string | null
          seller_id: string
        }
        ComputedFields: never
        Insert: {
          buyer_id: string
          created_at?: string
          delivery_address?: string | null
          delivery_instructions?: string | null
          delivery_request_id?: string | null
          id?: string
          label_status?: string
          order_id: string
          pickup_address?: string | null
          pickup_instructions?: string | null
          qr_token?: string
          scanned_at?: string | null
          seller_id: string
        }
        Update: {
          buyer_id?: string
          created_at?: string
          delivery_address?: string | null
          delivery_instructions?: string | null
          delivery_request_id?: string | null
          id?: string
          label_status?: string
          order_id?: string
          pickup_address?: string | null
          pickup_instructions?: string | null
          qr_token?: string
          scanned_at?: string | null
          seller_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipping_labels_delivery_request_id_fkey"
            columns: ["delivery_request_id"]
            isOneToOne: false
            referencedRelation: "delivery_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipping_labels_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_assistants: {
        Row: {
          delivery_note: string | null
          enabled: boolean
          faq: NonNullable<Json>
          instructions: string | null
          owner_id: string
          tone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          delivery_note?: string | null
          enabled?: boolean
          faq?: NonNullable<Json>
          instructions?: string | null
          owner_id: string
          tone?: string
          updated_at?: string
        }
        Update: {
          delivery_note?: string | null
          enabled?: boolean
          faq?: NonNullable<Json>
          instructions?: string | null
          owner_id?: string
          tone?: string
          updated_at?: string
        }
        Relationships: []
      }
      shop_members: {
        Row: {
          created_at: string
          id: string
          invited_by: string | null
          role: string
          shop_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invited_by?: string | null
          role?: string
          shop_id: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          invited_by?: string | null
          role?: string
          shop_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_members_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      shopping_lists: {
        Row: {
          items: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          items?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          items?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      shops: {
        Row: {
          accepts_cod: boolean
          banner_url: string | null
          business_type: string
          city: string | null
          country: string
          created_at: string
          description: string | null
          id: string
          lat: number | null
          lng: number | null
          logo_url: string | null
          name: string
          opening_hours: NonNullable<Json>
          owner_id: string
          quick_replies: NonNullable<Json>
          return_days: number
          sections: NonNullable<Json>
          slug: string
          store_pickup_address: string | null
          tagline: string | null
          theme_color: string | null
          updated_at: string
          vacation_message: string | null
          vacation_mode: boolean
          vacation_until: string | null
          vat_number: string | null
          verified_onsite_at: string | null
          verified_onsite_by: string | null
        }
        ComputedFields: never
        Insert: {
          accepts_cod?: boolean
          banner_url?: string | null
          business_type?: string
          city?: string | null
          country?: string
          created_at?: string
          description?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          logo_url?: string | null
          name: string
          opening_hours?: NonNullable<Json>
          owner_id: string
          quick_replies?: NonNullable<Json>
          return_days?: number
          sections?: NonNullable<Json>
          slug: string
          store_pickup_address?: string | null
          tagline?: string | null
          theme_color?: string | null
          updated_at?: string
          vacation_message?: string | null
          vacation_mode?: boolean
          vacation_until?: string | null
          vat_number?: string | null
          verified_onsite_at?: string | null
          verified_onsite_by?: string | null
        }
        Update: {
          accepts_cod?: boolean
          banner_url?: string | null
          business_type?: string
          city?: string | null
          country?: string
          created_at?: string
          description?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          logo_url?: string | null
          name?: string
          opening_hours?: NonNullable<Json>
          owner_id?: string
          quick_replies?: NonNullable<Json>
          return_days?: number
          sections?: NonNullable<Json>
          slug?: string
          store_pickup_address?: string | null
          tagline?: string | null
          theme_color?: string | null
          updated_at?: string
          vacation_message?: string | null
          vacation_mode?: boolean
          vacation_until?: string | null
          vat_number?: string | null
          verified_onsite_at?: string | null
          verified_onsite_by?: string | null
        }
        Relationships: []
      }
      site_banners: {
        Row: {
          created_at: string
          cta_href: string | null
          cta_label: string | null
          ends_at: string | null
          id: string
          image_url: string | null
          is_active: boolean
          placement: string
          sort_order: number
          starts_at: string | null
          subtitle: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          cta_href?: string | null
          cta_label?: string | null
          ends_at?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          placement?: string
          sort_order?: number
          starts_at?: string | null
          subtitle?: string | null
          title: string
        }
        Update: {
          created_at?: string
          cta_href?: string | null
          cta_label?: string | null
          ends_at?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          placement?: string
          sort_order?: number
          starts_at?: string | null
          subtitle?: string | null
          title?: string
        }
        Relationships: []
      }
      site_content: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      status_checks: {
        Row: {
          checked_at: string
          component: string
          detail: string | null
          id: number
          latency_ms: number | null
          ok: boolean
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          component: string
          detail?: string | null
          id?: never
          latency_ms?: number | null
          ok: boolean
        }
        Update: {
          checked_at?: string
          component?: string
          detail?: string | null
          id?: never
          latency_ms?: number | null
          ok?: boolean
        }
        Relationships: []
      }
      status_incidents: {
        Row: {
          created_by: string | null
          id: string
          message: string | null
          resolved_at: string | null
          severity: string
          started_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          id?: string
          message?: string | null
          resolved_at?: string | null
          severity?: string
          started_at?: string
          title: string
        }
        Update: {
          created_by?: string | null
          id?: string
          message?: string | null
          resolved_at?: string | null
          severity?: string
          started_at?: string
          title?: string
        }
        Relationships: []
      }
      stays: {
        Row: {
          check_in: string
          check_out: string
          created_at: string
          guest_id: string
          guests: number
          id: string
          nights: number
          notes: string | null
          order_id: string | null
          provider_id: string
          service_id: string
          status: string
          total: number
        }
        ComputedFields: never
        Insert: {
          check_in: string
          check_out: string
          created_at?: string
          guest_id: string
          guests?: number
          id?: string
          nights: number
          notes?: string | null
          order_id?: string | null
          provider_id: string
          service_id: string
          status?: string
          total: number
        }
        Update: {
          check_in?: string
          check_out?: string
          created_at?: string
          guest_id?: string
          guests?: number
          id?: string
          nights?: number
          notes?: string | null
          order_id?: string | null
          provider_id?: string
          service_id?: string
          status?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "stays_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_alerts: {
        Row: {
          created_at: string
          id: string
          notified_at: string | null
          product_id: string
          user_id: string
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notified_at?: string | null
          product_id: string
          user_id: string
          variant_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          notified_at?: string | null
          product_id?: string
          user_id?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_alerts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_alerts_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plans: {
        Row: {
          annual_price: number
          created_at: string
          features: Json | null
          id: string
          is_active: boolean | null
          name: string
          tier: string
        }
        ComputedFields: never
        Insert: {
          annual_price: number
          created_at?: string
          features?: Json | null
          id?: string
          is_active?: boolean | null
          name: string
          tier: string
        }
        Update: {
          annual_price?: number
          created_at?: string
          features?: Json | null
          id?: string
          is_active?: boolean | null
          name?: string
          tier?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          auto_renew: boolean
          created_at: string
          current_period_end: string
          id: string
          plan_id: string
          started_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_renew?: boolean
          created_at?: string
          current_period_end: string
          id?: string
          plan_id: string
          started_at?: string
          status?: string
          user_id: string
        }
        Update: {
          auto_renew?: boolean
          created_at?: string
          current_period_end?: string
          id?: string
          plan_id?: string
          started_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          category: string | null
          created_at: string
          first_response_at: string | null
          id: string
          message: string
          status: string
          subject: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          first_response_at?: string | null
          id?: string
          message: string
          status?: string
          subject: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string | null
          created_at?: string
          first_response_at?: string | null
          id?: string
          message?: string
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      tax_rates: {
        Row: {
          country: string
          name: string
          rate: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          country: string
          name: string
          rate: number
          updated_at?: string
        }
        Update: {
          country?: string
          name?: string
          rate?: number
          updated_at?: string
        }
        Relationships: []
      }
      ui_translations: {
        Row: {
          key: string
          lang: string
          reviewed: boolean
          updated_at: string
          updated_by: string | null
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          lang: string
          reviewed?: boolean
          updated_at?: string
          updated_by?: string | null
          value: string
        }
        Update: {
          key?: string
          lang?: string
          reviewed?: boolean
          updated_at?: string
          updated_by?: string | null
          value?: string
        }
        Relationships: []
      }
      user_auth_providers: {
        Row: {
          email: string | null
          id: string
          last_sign_in_at: string | null
          linked_at: string
          provider: string
          provider_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email?: string | null
          id?: string
          last_sign_in_at?: string | null
          linked_at?: string
          provider: string
          provider_id: string
          user_id: string
        }
        Update: {
          email?: string | null
          id?: string
          last_sign_in_at?: string | null
          linked_at?: string
          provider?: string
          provider_id?: string
          user_id?: string
        }
        Relationships: []
      }
      user_preferences: {
        Row: {
          cookie_consent: Json | null
          created_at: string
          currency: string
          data_saver: boolean
          dismissed_buyer_onboarding: boolean
          dismissed_driver_onboarding: boolean
          dismissed_employer_onboarding: boolean
          dismissed_freelance_onboarding: boolean
          dismissed_provider_onboarding: boolean
          dismissed_seller_onboarding: boolean
          email_notifications: boolean
          id: string
          language: string
          notify_prefs: NonNullable<Json>
          sms_notifications: boolean
          theme: string | null
          updated_at: string
          user_id: string
          whatsapp_notifications: boolean
          whatsapp_number: string | null
        }
        ComputedFields: never
        Insert: {
          cookie_consent?: Json | null
          created_at?: string
          currency?: string
          data_saver?: boolean
          dismissed_buyer_onboarding?: boolean
          dismissed_driver_onboarding?: boolean
          dismissed_employer_onboarding?: boolean
          dismissed_freelance_onboarding?: boolean
          dismissed_provider_onboarding?: boolean
          dismissed_seller_onboarding?: boolean
          email_notifications?: boolean
          id?: string
          language?: string
          notify_prefs?: NonNullable<Json>
          sms_notifications?: boolean
          theme?: string | null
          updated_at?: string
          user_id: string
          whatsapp_notifications?: boolean
          whatsapp_number?: string | null
        }
        Update: {
          cookie_consent?: Json | null
          created_at?: string
          currency?: string
          data_saver?: boolean
          dismissed_buyer_onboarding?: boolean
          dismissed_driver_onboarding?: boolean
          dismissed_employer_onboarding?: boolean
          dismissed_freelance_onboarding?: boolean
          dismissed_provider_onboarding?: boolean
          dismissed_seller_onboarding?: boolean
          email_notifications?: boolean
          id?: string
          language?: string
          notify_prefs?: NonNullable<Json>
          sms_notifications?: boolean
          theme?: string | null
          updated_at?: string
          user_id?: string
          whatsapp_notifications?: boolean
          whatsapp_number?: string | null
        }
        Relationships: []
      }
      user_risk_scores: {
        Row: {
          score: number
          signals: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          score: number
          signals: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          score?: number
          signals?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_role_events: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: number
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: never
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: never
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_subscriptions: {
        Row: {
          company_name: string | null
          company_size: string | null
          created_at: string
          expires_at: string
          id: string
          location_type: string | null
          plan_id: string
          starts_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_name?: string | null
          company_size?: string | null
          created_at?: string
          expires_at: string
          id?: string
          location_type?: string | null
          plan_id: string
          starts_at?: string
          status?: string
          user_id: string
        }
        Update: {
          company_name?: string | null
          company_size?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          location_type?: string | null
          plan_id?: string
          starts_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      vat_rates: {
        Row: {
          country: string
          label: string
          note: string | null
          rate: number
        }
        ComputedFields: never
        Insert: {
          country: string
          label: string
          note?: string | null
          rate: number
        }
        Update: {
          country?: string
          label?: string
          note?: string | null
          rate?: number
        }
        Relationships: []
      }
      vendor_violations: {
        Row: {
          admin_notes: string | null
          created_at: string
          description: string | null
          evidence_url: string | null
          id: string
          order_id: string | null
          penalty_applied: string | null
          reported_by: string | null
          reviewed_at: string | null
          seller_id: string
          status: string
          violation_type: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          created_at?: string
          description?: string | null
          evidence_url?: string | null
          id?: string
          order_id?: string | null
          penalty_applied?: string | null
          reported_by?: string | null
          reviewed_at?: string | null
          seller_id: string
          status?: string
          violation_type?: string
        }
        Update: {
          admin_notes?: string | null
          created_at?: string
          description?: string | null
          evidence_url?: string | null
          id?: string
          order_id?: string | null
          penalty_applied?: string | null
          reported_by?: string | null
          reviewed_at?: string | null
          seller_id?: string
          status?: string
          violation_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_violations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      vulnerability_reports: {
        Row: {
          contact: string | null
          created_at: string
          details: string
          id: string
          reporter: string | null
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          contact?: string | null
          created_at?: string
          details: string
          id?: string
          reporter?: string | null
          status?: string
          title: string
        }
        Update: {
          contact?: string | null
          created_at?: string
          details?: string
          id?: string
          reporter?: string | null
          status?: string
          title?: string
        }
        Relationships: []
      }
      wallet_freezes: {
        Row: {
          detail: NonNullable<Json>
          frozen_at: string
          frozen_by: string | null
          id: string
          lifted_at: string | null
          lifted_by: string | null
          note: string | null
          reason: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          detail?: NonNullable<Json>
          frozen_at?: string
          frozen_by?: string | null
          id?: string
          lifted_at?: string | null
          lifted_by?: string | null
          note?: string | null
          reason: string
          user_id: string
        }
        Update: {
          detail?: NonNullable<Json>
          frozen_at?: string
          frozen_by?: string | null
          id?: string
          lifted_at?: string | null
          lifted_by?: string | null
          note?: string | null
          reason?: string
          user_id?: string
        }
        Relationships: []
      }
      wallet_transactions: {
        Row: {
          amount: number
          created_at: string
          description: string | null
          id: string
          metadata: Json | null
          payment_method: string | null
          reference_id: string | null
          status: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          description?: string | null
          id?: string
          metadata?: Json | null
          payment_method?: string | null
          reference_id?: string | null
          status?: string
          type: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          description?: string | null
          id?: string
          metadata?: Json | null
          payment_method?: string | null
          reference_id?: string | null
          status?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      wallet_vault: {
        Row: {
          changed_at: string
          enabled: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          enabled?: boolean
          user_id: string
        }
        Update: {
          changed_at?: string
          enabled?: boolean
          user_id?: string
        }
        Relationships: []
      }
      wallets: {
        Row: {
          balance: number
          created_at: string
          id: string
          total_earned: number
          total_withdrawn: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          id?: string
          total_earned?: number
          total_withdrawn?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          balance?: number
          created_at?: string
          id?: string
          total_earned?: number
          total_withdrawn?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      warehouse_stock: {
        Row: {
          product_id: string
          qty: number
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          product_id: string
          qty?: number
          warehouse_id: string
        }
        Update: {
          product_id?: string
          qty?: number
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_stock_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouses: {
        Row: {
          address: string | null
          city: string | null
          created_at: string
          id: string
          is_primary: boolean
          lat: number | null
          lng: number | null
          name: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          created_at?: string
          id?: string
          is_primary?: boolean
          lat?: number | null
          lng?: number | null
          name: string
          owner_id: string
        }
        Update: {
          address?: string | null
          city?: string | null
          created_at?: string
          id?: string
          is_primary?: boolean
          lat?: number | null
          lng?: number | null
          name?: string
          owner_id?: string
        }
        Relationships: []
      }
      web_vitals: {
        Row: {
          connection: string | null
          created_at: string
          device: string | null
          id: number
          name: string
          path: string | null
          rating: string | null
          release: string | null
          value: number
        }
        ComputedFields: never
        Insert: {
          connection?: string | null
          created_at?: string
          device?: string | null
          id?: never
          name: string
          path?: string | null
          rating?: string | null
          release?: string | null
          value: number
        }
        Update: {
          connection?: string | null
          created_at?: string
          device?: string | null
          id?: never
          name?: string
          path?: string | null
          rating?: string | null
          release?: string | null
          value?: number
        }
        Relationships: []
      }
      webhook_receipts: {
        Row: {
          provider: string
          received_at: string
          sig_hash: string
        }
        ComputedFields: never
        Insert: {
          provider: string
          received_at?: string
          sig_hash: string
        }
        Update: {
          provider?: string
          received_at?: string
          sig_hash?: string
        }
        Relationships: []
      }
      work_tickets: {
        Row: {
          client_id: string | null
          client_label: string | null
          code: string
          created_at: string
          due_at: string | null
          history: NonNullable<Json>
          id: string
          items: NonNullable<Json>
          notes: string | null
          owner_id: string
          paid: boolean
          status: string
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          client_label?: string | null
          code: string
          created_at?: string
          due_at?: string | null
          history?: NonNullable<Json>
          id?: string
          items?: NonNullable<Json>
          notes?: string | null
          owner_id: string
          paid?: boolean
          status?: string
          total?: number
          updated_at?: string
        }
        Update: {
          client_id?: string | null
          client_label?: string | null
          code?: string
          created_at?: string
          due_at?: string | null
          history?: NonNullable<Json>
          id?: string
          items?: NonNullable<Json>
          notes?: string | null
          owner_id?: string
          paid?: boolean
          status?: string
          total?: number
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      driver_profiles_public: {
        Row: {
          average_rating: number | null
          badge: string | null
          created_at: string | null
          id: string | null
          is_available: boolean | null
          loyalty_points: number | null
          photo_url: string | null
          total_deliveries: number | null
          updated_at: string | null
          user_id: string | null
          vehicle_type: string | null
          zone: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      freelance_profiles_public: {
        Row: {
          availability: string | null
          bio: string | null
          contract_types: string[] | null
          created_at: string | null
          experience_years: number | null
          hourly_rate: number | null
          id: string | null
          is_featured: boolean | null
          languages: string[] | null
          location: string | null
          open_to_work: boolean | null
          photo_url: string | null
          portfolio_urls: string[] | null
          realizations: Json | null
          skills: string[] | null
          social_links: Json | null
          title: string | null
          updated_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      profiles_public: {
        Row: {
          avatar_url: string | null
          bio: string | null
          created_at: string | null
          full_name: string | null
          id: string | null
          is_verified: boolean | null
          location: string | null
          user_id: string | null
          username: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      console_admin_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      console_allow_ip: { Args: { p_cidr: string; p_label?: string }; Returns: Json }
      console_decide_device: { Args: { p_action: string; p_device: string }; Returns: Json }
      console_fail: { Args: { p_kind: string }; Returns: Json }
      console_register_device: { Args: { p_label?: string }; Returns: Json }
      console_remove_ip: { Args: { p_id: string }; Returns: Json }
      console_set_network: { Args: { p_countries?: string[]; p_ip_allowlist_on: boolean }; Returns: Json }
      admin_set_verified: { Args: { p_user: string; p_verified: boolean; p_reason?: string | null }; Returns: Json }
      admin_review_kyc: { Args: { p_doc: string; p_status: string; p_reason?: string | null }; Returns: Json }
      console_status: { Args: Record<PropertyKey, never>; Returns: Json }
      console_unlock: { Args: { p_user: string }; Returns: Json }
      _admin_log: {
        Args: {
          p_action: string
          p_after: Json
          p_table: string
          p_target: string
        }
        Returns: undefined
      }
      _agency_driver: {
        Args: { p_driver: string }
        Returns: {
          agency_id: string
          driver_id: string
          joined_at: string
          removed_at: string | null
          share_pct: number
          status: string
          vehicle_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "mobility_agency_drivers"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      _ambassador_bonus: {
        Args: {
          p_amount: number
          p_kind: string
          p_label: string
          p_referred: string
        }
        Returns: undefined
      }
      _app_due: {
        Args: {
          d: Omit<
            Database["public"]["Tables"]["delivery_requests"]["Row"],
            Database["public"]["Tables"]["delivery_requests"]["ComputedFields"]
          >
          o: Omit<
            Database["public"]["Tables"]["orders"]["Row"],
            Database["public"]["Tables"]["orders"]["ComputedFields"]
          >
        }
        Returns: number
      }
      _audit_row_hash: {
        Args: {
          p_prev: string
          r: Omit<
            Database["public"]["Tables"]["admin_audit_log"]["Row"],
            Database["public"]["Tables"]["admin_audit_log"]["ComputedFields"]
          >
        }
        Returns: string
      }
      _backup_key: { Args: Record<PropertyKey, never>; Returns: string }
      _conversation_between: { Args: { a: string; b: string }; Returns: string }
      _current_device_is_new: { Args: { p_user: string }; Returns: boolean }
      _data_key: { Args: Record<PropertyKey, never>; Returns: string }
      _dec: { Args: { p: string }; Returns: string }
      _device_hash: { Args: { p_ip: unknown; p_ua: string }; Returns: string }
      _enc: { Args: { p: string }; Returns: string }
      _finalize_checkout: { Args: { p_checkout_id: string }; Returns: Json }
      _food_can: {
        Args: { p_place: string; p_roles?: string[] }
        Returns: boolean
      }
      _food_card: {
        Args: {
          f: Omit<
            Database["public"]["Tables"]["food_places"]["Row"],
            Database["public"]["Tables"]["food_places"]["ComputedFields"]
          >
          p_lat?: number
          p_lng?: number
        }
        Returns: Json
      }
      _food_clean_options: { Args: { p: Json }; Returns: Json }
      _food_complete: { Args: { p_order: string }; Returns: undefined }
      _food_dispatch: { Args: { p_order: string }; Returns: undefined }
      _food_is_open: {
        Args: {
          f: Omit<
            Database["public"]["Tables"]["food_places"]["Row"],
            Database["public"]["Tables"]["food_places"]["ComputedFields"]
          >
          p_at?: string
        }
        Returns: boolean
      }
      _food_item_on: {
        Args: {
          i: Omit<
            Database["public"]["Tables"]["food_items"]["Row"],
            Database["public"]["Tables"]["food_items"]["ComputedFields"]
          >
          p_at?: string
          p_country: string
        }
        Returns: boolean
      }
      _food_local: {
        Args: { p_at?: string; p_country: string }
        Returns: string
      }
      _food_media: { Args: { p_new: string; p_old?: string }; Returns: string }
      _food_notify_staff: {
        Args: {
          p_link: string
          p_message: string
          p_place: string
          p_roles?: string[]
          p_title: string
        }
        Returns: undefined
      }
      _food_prep: {
        Args: {
          f: Omit<
            Database["public"]["Tables"]["food_places"]["Row"],
            Database["public"]["Tables"]["food_places"]["ComputedFields"]
          >
        }
        Returns: number
      }
      _food_price_lines: {
        Args: {
          f: Omit<
            Database["public"]["Tables"]["food_places"]["Row"],
            Database["public"]["Tables"]["food_places"]["ComputedFields"]
          >
          p_at: string
          p_commit: boolean
          p_items: Json
        }
        Returns: Json
      }
      _food_ref: { Args: { p_prefix: string }; Returns: string }
      _food_refund: {
        Args: {
          o: Omit<
            Database["public"]["Tables"]["food_orders"]["Row"],
            Database["public"]["Tables"]["food_orders"]["ComputedFields"]
          >
          p_reason: string
        }
        Returns: undefined
      }
      _food_slug: { Args: { p_name: string }; Returns: string }
      _four_eyes: {
        Args: { p_action: string; p_amount: number; p_payload: Json }
        Returns: undefined
      }
      _mask_phone: { Args: { p_digits: string }; Returns: string }
      _may_drive: {
        Args: { p_user: string; p_vehicle: string }
        Returns: boolean
      }
      _mobility_fleet_split: {
        Args: {
          p_net: number
          t: Omit<
            Database["public"]["Tables"]["mobility_trips"]["Row"],
            Database["public"]["Tables"]["mobility_trips"]["ComputedFields"]
          >
        }
        Returns: number
      }
      _mobility_promo: {
        Args: { p_code: string; p_price: number; p_user: string }
        Returns: Json
      }
      _mobility_refund: {
        Args: {
          p_keep_for_provider?: number
          p_label?: string
          t: Omit<
            Database["public"]["Tables"]["mobility_trips"]["Row"],
            Database["public"]["Tables"]["mobility_trips"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      _mobility_settle: {
        Args: {
          t: Omit<
            Database["public"]["Tables"]["mobility_trips"]["Row"],
            Database["public"]["Tables"]["mobility_trips"]["ComputedFields"]
          >
        }
        Returns: number
      }
      _money_out_guard: {
        Args: { p_amount: number; p_kind: string; p_user: string }
        Returns: undefined
      }
      _notify_staff: {
        Args: { p_link?: string; p_message: string; p_title: string }
        Returns: undefined
      }
      _ops_clear: { Args: { p_key: string }; Returns: boolean }
      _ops_raise: {
        Args: {
          p_detail?: Json
          p_key: string
          p_message: string
          p_severity: string
          p_team: string
          p_title: string
        }
        Returns: boolean
      }
      _order_delivery_points: {
        Args: { p_order_id: string }
        Returns: Record<string, unknown>
      }
      _own_upload: { Args: { p_url: string }; Returns: boolean }
      _payout_first_free: {
        Args: { p_digits: string; p_user: string }
        Returns: boolean
      }
      _phone_hash: { Args: { p_digits: string }; Returns: string }
      _pickup_delivery: {
        Args: { p_by: string; p_id: string; p_method: string }
        Returns: Json
      }
      _place_order: { Args: { p: Json; p_buyer: string }; Returns: Json }
      _random_code: { Args: { p_len: number }; Returns: string }
      _re_can_manage: {
        Args: {
          l: Omit<
            Database["public"]["Tables"]["re_listings"]["Row"],
            Database["public"]["Tables"]["re_listings"]["ComputedFields"]
          >
          p_user: string
        }
        Returns: boolean
      }
      _re_card: {
        Args: {
          l: Omit<
            Database["public"]["Tables"]["re_listings"]["Row"],
            Database["public"]["Tables"]["re_listings"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      _re_credit: {
        Args: {
          p_amount: number
          p_earned?: boolean
          p_label: string
          p_ref: string
          p_type: string
          p_user: string
        }
        Returns: undefined
      }
      _re_debit: {
        Args: {
          p_amount: number
          p_label: string
          p_ref: string
          p_type: string
          p_user: string
        }
        Returns: undefined
      }
      _re_payee: {
        Args: {
          l: Omit<
            Database["public"]["Tables"]["re_listings"]["Row"],
            Database["public"]["Tables"]["re_listings"]["ComputedFields"]
          >
        }
        Returns: string
      }
      _re_release: {
        Args: {
          p_amount: number
          p_host: string
          p_label: string
          p_pct: number
          p_ref: string
        }
        Returns: number
      }
      _re_settle_entry: {
        Args: {
          d: Omit<
            Database["public"]["Tables"]["re_deals"]["Row"],
            Database["public"]["Tables"]["re_deals"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      _record_contact_violation: {
        Args: {
          p_excerpt: string
          p_source: string
          p_target: string
          p_user: string
        }
        Returns: undefined
      }
      _release_delivery: {
        Args: {
          d: Omit<
            Database["public"]["Tables"]["delivery_requests"]["Row"],
            Database["public"]["Tables"]["delivery_requests"]["ComputedFields"]
          >
          p_reason: string
          p_status: string
        }
        Returns: undefined
      }
      _restore_drill_table: {
        Args: { p_rows: Json; p_table: string }
        Returns: Json
      }
      _savings_close: {
        Args: {
          g: Omit<
            Database["public"]["Tables"]["savings_goals"]["Row"],
            Database["public"]["Tables"]["savings_goals"]["ComputedFields"]
          >
          p_status: string
        }
        Returns: undefined
      }
      _savings_stock: {
        Args: {
          g: Omit<
            Database["public"]["Tables"]["savings_goals"]["Row"],
            Database["public"]["Tables"]["savings_goals"]["ComputedFields"]
          >
          p_delta: number
        }
        Returns: undefined
      }
      _sec_event: {
        Args: { p_detail?: Json; p_kind: string; p_user: string }
        Returns: undefined
      }
      _sec_num: { Args: { p_default: number; p_key: string }; Returns: number }
      _settle_group_buy: { Args: { p_id: string }; Returns: undefined }
      _settle_handover: { Args: { p_order_id: string }; Returns: Json }
      _ticket_code: { Args: Record<PropertyKey, never>; Returns: string }
      _ua_label: { Args: { p_ua: string }; Returns: string }
      _withdraw_hold_until: { Args: { p_user: string }; Returns: string }
      accept_delivery: { Args: { p_id: string }; Returns: Json }
      accept_mobility: {
        Args: { p_trip: string; p_vehicle?: string }
        Returns: Json
      }
      accept_quote: {
        Args: { p_address?: string; p_quote_id: string }
        Returns: Json
      }
      accept_shop_invite: { Args: { p_shop_id: string }; Returns: undefined }
      accounting_export: {
        Args: { p_from: string; p_seller?: string; p_to: string }
        Returns: {
          commission: number
          label: string
          net: number
          order_date: string
          order_ref: string
          payment: string
          status: string
          total_ht: number
          total_ttc: number
          vat: number
          vat_rate: number
        }[]
      }
      add_application_note: {
        Args: { p_body: string; p_id: string }
        Returns: undefined
      }
      add_delivery_delay: {
        Args: {
          p_delivery_id: string
          p_lat?: number
          p_lng?: number
          p_minutes: number
          p_note?: string
          p_reason: string
        }
        Returns: Json
      }
      add_payout_number: {
        Args: { p_method: string; p_phone: string }
        Returns: Json
      }
      admin_ack_ops_alert: { Args: { p_id: number }; Returns: undefined }
      admin_ai_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_answer_ticket: {
        Args: { p_id: string; p_reply?: string; p_status: string }
        Returns: undefined
      }
      admin_approvals_list: {
        Args: { p_status?: string }
        Returns: {
          action: string
          amount: number
          created_at: string
          decided_at: string
          decided_by: string
          decider: string
          error: string
          id: string
          mine: boolean
          note: string
          payload: Json
          reason: string
          requested_by: string
          requester: string
          status: string
        }[]
      }
      admin_companies: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_decide_approval: {
        Args: { p_approve: boolean; p_id: string; p_note?: string }
        Returns: Json
      }
      admin_disputes_unified: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_experiment_results: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_find_user: { Args: { p_email: string }; Returns: string }
      admin_handle_sos: {
        Args: { p_note?: string; p_sos: string }
        Returns: undefined
      }
      admin_integration_urls: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_job_queue: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_lift_rider_suspension: {
        Args: { p_user: string }
        Returns: undefined
      }
      admin_linked_accounts: {
        Args: { p_days?: number }
        Returns: {
          accounts: number
          fp_hash: string
          last_seen: string
          users: Json
        }[]
      }
      admin_mark_secret_rotated: {
        Args: { p_name: string }
        Returns: undefined
      }
      admin_mobility_agencies: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_mobility_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_mobility_safety: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_ops_alerts: { Args: { p_days?: number }; Returns: Json }
      admin_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_products_without_visual: {
        Args: { p_limit?: number }
        Returns: {
          id: string
          image: string
        }[]
      }
      admin_promos: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_request_approval: {
        Args: {
          p_action: string
          p_amount?: number
          p_payload: Json
          p_reason?: string
        }
        Returns: string
      }
      admin_resolve_mobility: {
        Args: {
          p_deposit_to_owner?: number
          p_note?: string
          p_refund?: number
          p_trip: string
        }
        Returns: undefined
      }
      admin_retry_job: { Args: { p_id: number }; Returns: undefined }
      admin_reveal_payout: { Args: { p_tx: string }; Returns: string }
      admin_review_agency: {
        Args: { p_agency: string; p_note?: string; p_status: string }
        Returns: Json
      }
      admin_review_company: {
        Args: {
          p_company: string
          p_credit_limit?: number
          p_note?: string
          p_status: string
        }
        Returns: undefined
      }
      admin_review_mobility_document: {
        Args: { p_doc: string; p_note?: string; p_status: string }
        Returns: undefined
      }
      admin_review_vehicle: {
        Args: { p_note?: string; p_status: string; p_vehicle: string }
        Returns: undefined
      }
      admin_risk_list: {
        Args: { p_min?: number }
        Returns: {
          email: string
          full_name: string
          score: number
          signals: Json
          updated_at: string
          user_id: string
        }[]
      }
      admin_save_promo: { Args: { p: Json }; Returns: string }
      admin_secret_rotation: {
        Args: Record<PropertyKey, never>
        Returns: {
          age_days: number
          last_rotated: string
          location: string
          max_age_days: number
          name: string
          notes: string
          overdue: boolean
        }[]
      }
      admin_set_staff_role: {
        Args: { p_on: boolean; p_team: string; p_user: string }
        Returns: undefined
      }
      admin_staff_list: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          has_mfa: boolean
          teams: string[]
          user_id: string
        }[]
      }
      admin_verify_audit_chain: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_wallet_freeze: {
        Args: { p_reason: string; p_user: string }
        Returns: undefined
      }
      admin_wallet_freezes: {
        Args: { p_active?: boolean }
        Returns: {
          detail: Json
          frozen_at: string
          full_name: string
          id: string
          lifted_at: string
          note: string
          reason: string
          user_id: string
        }[]
      }
      admin_wallet_unfreeze: {
        Args: { p_note?: string; p_user: string }
        Returns: undefined
      }
      admin_web_vitals: { Args: { p_days?: number }; Returns: Json }
      admin_withdrawal_decide: {
        Args: { p_decision: string; p_note?: string; p_tx: string }
        Returns: undefined
      }
      admin_withdrawals: {
        Args: { p_status?: string }
        Returns: {
          account_age_days: number
          amount: number
          created_at: string
          flags: string[]
          full_name: string
          id: string
          method: string
          phone_masked: string
          status: string
          user_id: string
          verified: boolean
        }[]
      }
      advance_mobility: {
        Args: { p_action: string; p_damage?: string; p_trip: string }
        Returns: Json
      }
      agency_create_invite: { Args: Record<PropertyKey, never>; Returns: Json }
      agency_remove_driver: { Args: { p_driver: string }; Returns: Json }
      agency_update_driver: {
        Args: { p_driver: string; p_share: number; p_vehicle: string }
        Returns: Json
      }
      agent_invite_merchant: {
        Args: {
          p_business_type: string
          p_city?: string
          p_name: string
          p_note?: string
        }
        Returns: Json
      }
      alert_stale_disputes: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      answer_visit: {
        Args: { p_accept: boolean; p_booking: string }
        Returns: undefined
      }
      apply_field_agent: {
        Args: { p_motivation?: string; p_zone: string }
        Returns: undefined
      }
      apply_referral: { Args: { p_referral_code: string }; Returns: boolean }
      apply_sanction: {
        Args: {
          p_days?: number
          p_kind: string
          p_note?: string
          p_user: string
          p_violation_id?: string
        }
        Returns: undefined
      }
      apply_to_job: {
        Args: {
          p_answers?: Json
          p_available_from?: string
          p_cover_letter: string
          p_cv_path?: string
          p_expected_salary?: number
          p_job_id: string
          p_proposed_rate?: number
        }
        Returns: Json
      }
      assign_own_role: {
        Args: { p_role: Database["public"]["Enums"]["app_role"] }
        Returns: undefined
      }
      assign_rental_driver: {
        Args: { p_driver: string; p_trip: string }
        Returns: Json
      }
      assistant_quota: { Args: { p_user: string }; Returns: number }
      auth_provider_name: { Args: { p: string }; Returns: string }
      auth_recent: { Args: { p_minutes: number }; Returns: boolean }
      auto_release_escrow: { Args: Record<PropertyKey, never>; Returns: number }
      award_loyalty_points: {
        Args: {
          p_description?: string
          p_points: number
          p_reference_id?: string
          p_type: string
          p_user_id: string
        }
        Returns: undefined
      }
      backup_restore_drill: { Args: Record<PropertyKey, never>; Returns: Json }
      block_mobility_dates: {
        Args: {
          p_end: string
          p_reason?: string
          p_start: string
          p_vehicle: string
        }
        Returns: string
      }
      book_slot: {
        Args: {
          p_address?: string
          p_notes?: string
          p_service_id: string
          p_starts_at: string
        }
        Returns: Json
      }
      book_stay: {
        Args: {
          p_check_in: string
          p_check_out: string
          p_guests?: number
          p_notes?: string
          p_service: string
        }
        Returns: Json
      }
      bulk_import_products: { Args: { p_rows: Json }; Returns: Json }
      calculate_delivery_price: {
        Args: {
          p_distance_km: number
          p_is_night?: boolean
          p_vehicle_type?: string
        }
        Returns: {
          base_price: number
          commission: number
          surcharge: number
          total: number
        }[]
      }
      call_internal_function: {
        Args: { p_body?: Json; p_fn: string }
        Returns: number
      }
      call_notifications_cron: { Args: { p_action: string }; Returns: number }
      can_manage_seller: { Args: { p_seller: string }; Returns: boolean }
      cancel_booking: { Args: { p_booking_id: string }; Returns: undefined }
      cancel_delivery_request: { Args: { p_id: string }; Returns: Json }
      cancel_interview: {
        Args: { p_id: string; p_reason?: string }
        Returns: undefined
      }
      cancel_live: { Args: { p_id: string }; Returns: undefined }
      cancel_mobility: {
        Args: { p_reason?: string; p_trip: string }
        Returns: Json
      }
      cancel_my_withdrawal: { Args: { p_tx: string }; Returns: undefined }
      cancel_parcel: { Args: { p_id: string }; Returns: Json }
      cancel_return: { Args: { p_id: string }; Returns: undefined }
      cancel_savings: { Args: { p_goal_id: string }; Returns: undefined }
      cancel_stay: { Args: { p_stay: string }; Returns: undefined }
      cash_cutover: { Args: Record<PropertyKey, never>; Returns: string }
      check_boost_target: {
        Args: { p_target: string; p_type: string }
        Returns: undefined
      }
      check_mobility_documents: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      check_mobility_promo: {
        Args: { p_code: string; p_price: number }
        Returns: Json
      }
      city_point: { Args: { p_text: string }; Returns: Record<string, unknown> }
      claim_challenge: { Args: { p_key: string }; Returns: Json }
      claim_merchant_invite: { Args: { p_code: string }; Returns: Json }
      cleanup_guests: { Args: Record<PropertyKey, never>; Returns: number }
      close_company_invoices: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      commission_rate: {
        Args: { p_amount?: number; p_kind: string; p_seller: string }
        Returns: number
      }
      company_invite: { Args: { p_role?: string }; Returns: Json }
      company_outstanding: { Args: { p_company: string }; Returns: number }
      company_role: { Args: { p_company: string }; Returns: string }
      compare_basket: {
        Args: {
          p_city?: string
          p_items: string[]
          p_lat?: number
          p_lng?: number
        }
        Returns: Json
      }
      complete_lesson: {
        Args: { p_answers: number[]; p_lesson: string }
        Returns: Json
      }
      complete_service: {
        Args: { p_note?: string; p_order_id: string }
        Returns: Json
      }
      compliance_mode: { Args: Record<PropertyKey, never>; Returns: boolean }
      compute_match: {
        Args: {
          p_answers: Json
          p_cv_text: string
          p_exp: number
          p_job: Omit<
            Database["public"]["Tables"]["jobs"]["Row"],
            Database["public"]["Tables"]["jobs"]["ComputedFields"]
          >
          p_langs: string[]
          p_location: string
          p_skills: string[]
        }
        Returns: Json
      }
      compute_user_risk: { Args: { p_user: string }; Returns: Json }
      confirm_handover: {
        Args: { p_code: string; p_order_id: string }
        Returns: Json
      }
      confirm_newsletter: { Args: { p_token: string }; Returns: Json }
      confirm_order_reception: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      confirm_parcel: { Args: { p_token: string }; Returns: Json }
      confirm_return_received: { Args: { p_id: string }; Returns: Json }
      contribute_savings: {
        Args: { p_amount: number; p_goal_id: string }
        Returns: Json
      }
      create_company: {
        Args: { p_city?: string; p_name: string; p_tax_id?: string }
        Returns: string
      }
      create_delivery_route: {
        Args: { p_ordered: string[]; p_total_km?: number }
        Returns: string
      }
      create_group_buy: {
        Args: {
          p_days?: number
          p_group_price: number
          p_product_id: string
          p_target_qty: number
          p_variant_id?: string
        }
        Returns: string
      }
      create_parcel: { Args: { p: Json }; Returns: Json }
      create_pending_checkout: {
        Args: { p_common?: Json; p_items: Json }
        Returns: Json
      }
      create_savings_goal: {
        Args: {
          p_deadline?: string
          p_product_id: string
          p_quantity?: number
          p_shipping_address?: string
          p_variant_id?: string
        }
        Returns: string
      }
      create_savings_plan: {
        Args: {
          p_address_id?: string
          p_duration_days?: number
          p_installments?: number
          p_plan?: string
          p_product_id: string
          p_quantity?: number
          p_variant_id?: string
        }
        Returns: string
      }
      create_secure_order: {
        Args: {
          p_notes?: string
          p_payment_method?: string
          p_phone?: string
          p_product_id?: string
          p_promo_code?: string
          p_quantity?: number
          p_service_id?: string
          p_shipping_address?: string
        }
        Returns: Json
      }
      create_ticket: {
        Args: {
          p_client_label?: string
          p_due_at?: string
          p_items: Json
          p_notes?: string
          p_owner?: string
          p_paid?: boolean
        }
        Returns: Json
      }
      credit_from_provider: {
        Args: {
          p_external?: string
          p_id: string
          p_paid_amount: number
          p_paid_currency: string
          p_status: string
        }
        Returns: Json
      }
      credit_wallet_from_fedapay: {
        Args: { p_fedapay_id: number; p_mode?: string; p_status: string }
        Returns: Json
      }
      current_plan: {
        Args: { p_user?: string }
        Returns: {
          ai_replies: number
          features: string[]
          id: string
          is_active: boolean
          kind: string
          max_listings: number | null
          name: string
          price_month: number
          sort: number
          tagline: string | null
        }
        SetofOptions: {
          from: "*"
          to: "plans"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      deactivate_own_role: {
        Args: { p_role: Database["public"]["Enums"]["app_role"] }
        Returns: Json
      }
      debit_wallet:
        | { Args: { p_amount: number }; Returns: undefined }
        | {
            Args: {
              p_amount: number
              p_payment_method?: string
              p_phone?: string
            }
            Returns: undefined
          }
      decline_delivery: {
        Args: { p_id: string; p_reason?: string }
        Returns: Json
      }
      decline_service_request: {
        Args: { p_id: string; p_reason?: string }
        Returns: undefined
      }
      default_interview_questions: {
        Args: { p_skills: string[]; p_title: string }
        Returns: Json
      }
      delay_reason_label: { Args: { p: string }; Returns: string }
      delete_mobility_maintenance: { Args: { p_id: string }; Returns: Json }
      delete_mobility_place: { Args: { p_id: string }; Returns: Json }
      delete_mobility_vehicle: { Args: { p_id: string }; Returns: undefined }
      delete_payout_number: { Args: { p_id: string }; Returns: undefined }
      delivery_is_night: { Args: { p_at?: string }; Returns: boolean }
      delivery_minutes: {
        Args: { p_km: number; p_vehicle: string }
        Returns: number
      }
      delivery_night_pct: { Args: { p_out_of_city: boolean }; Returns: number }
      delivery_out_of_city: {
        Args: {
          la1: number
          la2: number
          ln1: number
          ln2: number
          t1: string
          t2: string
        }
        Returns: boolean
      }
      delivery_ref: {
        Args: {
          d: Omit<
            Database["public"]["Tables"]["delivery_requests"]["Row"],
            Database["public"]["Tables"]["delivery_requests"]["ComputedFields"]
          >
        }
        Returns: string
      }
      delivery_steps: { Args: { p_delivery_id: string }; Returns: Json }
      delivery_tariff: {
        Args: {
          p_km: number
          p_night?: boolean
          p_out_of_city?: boolean
          p_vehicle: string
        }
        Returns: {
          base_price: number
          commission: number
          multiplier: number
          per_km: number
          surcharge: number
          total: number
        }[]
      }
      driver_public: { Args: { p_user: string }; Returns: Json }
      enqueue_job: {
        Args: { p_delay?: string; p_kind: string; p_payload: Json }
        Returns: number
      }
      escrow_enabled: { Args: Record<PropertyKey, never>; Returns: boolean }
      estimate_customs: {
        Args: { p_amount: number; p_from: string; p_to: string }
        Returns: Json
      }
      estimate_delivery_km: { Args: { p_order_id: string }; Returns: number }
      expire_featured: { Args: Record<PropertyKey, never>; Returns: undefined }
      expire_mobility: { Args: Record<PropertyKey, never>; Returns: number }
      expire_savings_plans: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      export_my_data: { Args: Record<PropertyKey, never>; Returns: Json }
      export_my_data_v2: { Args: Record<PropertyKey, never>; Returns: Json }
      f_unaccent: { Args: { "": string }; Returns: string }
      find_delivery_zone: {
        Args: { p_city: string; p_country: string; p_district?: string }
        Returns: {
          base_fee: number
          city: string
          country: string
          created_at: string
          district: string | null
          eta_hours: number
          id: string
          is_active: boolean
        }
        SetofOptions: {
          from: "*"
          to: "delivery_zones"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      finish_ai_interview: { Args: { p_id: string }; Returns: undefined }
      first_name_of: { Args: { p_user: string }; Returns: string }
      follow_ticket: { Args: { p_code: string }; Returns: undefined }
      food_admin_action: {
        Args: { p_action: string; p_note?: string; p_place: string }
        Returns: undefined
      }
      food_admin_list: { Args: { p_filter?: string }; Returns: Json }
      food_admin_resolve_catering: {
        Args: { p_id: string; p_note?: string; p_refund: number }
        Returns: undefined
      }
      food_answer_reservation: {
        Args: {
          p_action: string
          p_id: string
          p_note?: string
          p_table?: string
        }
        Returns: Json
      }
      food_buy_pass: { Args: { p_pass: string }; Returns: Json }
      food_catering_action: {
        Args: {
          p_action: string
          p_amount?: number
          p_id: string
          p_note?: string
        }
        Returns: Json
      }
      food_catering_request: {
        Args: { p: Json; p_place: string }
        Returns: Json
      }
      food_collect: { Args: { p_code: string; p_order: string }; Returns: Json }
      food_customer_action: {
        Args: { p_action: string; p_order: string }
        Returns: Json
      }
      food_daily: { Args: Record<PropertyKey, never>; Returns: Json }
      food_delete_category: { Args: { p_id: string }; Returns: undefined }
      food_delete_special: { Args: { p_id: string }; Returns: undefined }
      food_follow: { Args: { p_place: string }; Returns: boolean }
      food_handover: {
        Args: { p_agent_code: string; p_order: string }
        Returns: Json
      }
      food_invite: {
        Args: { p_place: string; p_role: string }
        Returns: string
      }
      food_item_status: {
        Args: { p_available?: boolean; p_delete?: boolean; p_id: string }
        Returns: undefined
      }
      food_join: { Args: { p_code: string }; Returns: Json }
      food_kitchen: { Args: { p_place: string }; Returns: Json }
      food_manager_space: { Args: { p_place?: string }; Returns: Json }
      food_my_space: { Args: Record<PropertyKey, never>; Returns: Json }
      food_num: { Args: { p_default: number; p_key: string }; Returns: number }
      food_place_order: { Args: { p: Json }; Returns: Json }
      food_place_public: { Args: { p_slug: string }; Returns: Json }
      food_quote: { Args: { p: Json }; Returns: Json }
      food_remove_staff: {
        Args: { p_place: string; p_user: string }
        Returns: undefined
      }
      food_reply_review: {
        Args: { p_reply: string; p_review: string }
        Returns: undefined
      }
      food_report: {
        Args: { p_details?: string; p_place: string; p_reason: string }
        Returns: undefined
      }
      food_reserve: {
        Args: {
          p_at: string
          p_note?: string
          p_occasion?: string
          p_party: number
          p_place: string
        }
        Returns: Json
      }
      food_review: {
        Args: {
          p_comment?: string
          p_order: string
          p_rating: number
          p_speed?: number
          p_taste?: number
        }
        Returns: undefined
      }
      food_save_category: {
        Args: {
          p_id?: string
          p_name: string
          p_place: string
          p_position?: number
        }
        Returns: string
      }
      food_save_item: { Args: { p: Json }; Returns: string }
      food_save_pass: { Args: { p: Json }; Returns: string }
      food_save_place: { Args: { p: Json }; Returns: Json }
      food_save_plan: { Args: { p: Json }; Returns: string }
      food_save_special: { Args: { p: Json }; Returns: string }
      food_search: { Args: { p?: Json }; Returns: Json }
      food_set_service: {
        Args: { p_busy_minutes?: number; p_paused?: boolean; p_place: string }
        Returns: Json
      }
      food_specials_today: { Args: { p?: Json }; Returns: Json }
      food_stats: { Args: { p_days?: number; p_place: string }; Returns: Json }
      food_submit_hygiene: {
        Args: { p_path: string; p_place: string }
        Returns: undefined
      }
      food_tick: { Args: Record<PropertyKey, never>; Returns: Json }
      food_update_order: {
        Args: {
          p_action: string
          p_minutes?: number
          p_order: string
          p_reason?: string
        }
        Returns: Json
      }
      format_address: {
        Args: {
          a: Omit<
            Database["public"]["Tables"]["addresses"]["Row"],
            Database["public"]["Tables"]["addresses"]["ComputedFields"]
          >
        }
        Returns: string
      }
      fraud_signals: {
        Args: Record<PropertyKey, never>
        Returns: {
          detail: string
          name: string
          signal: string
          user_id: string
          value: number
        }[]
      }
      generate_driver_badge: {
        Args: { p_contract_id: string }
        Returns: string
      }
      generate_recovery_codes: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      geo_city_of: {
        Args: { p_lat?: number; p_lng?: number; p_text: string }
        Returns: number
      }
      get_admin_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      get_available_slots: {
        Args: { p_date: string; p_service_id: string }
        Returns: {
          ends_at: string
          starts_at: string
        }[]
      }
      get_buyer_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      get_delivery_live: { Args: { p_delivery_id: string }; Returns: Json }
      get_delivery_tracking: { Args: { p_order_id: string }; Returns: Json }
      get_driver_stats: { Args: { p_days?: number }; Returns: Json }
      get_invoice: { Args: { p_order_id: string }; Returns: Json }
      get_job_pipeline: {
        Args: { p_job_id: string }
        Returns: {
          ai_summary: Json
          answers: Json
          available_from: string
          avatar_url: string
          cover_letter: string
          created_at: string
          cv_path: string
          email: string
          expected_salary: number
          experience_years: number
          freelance_id: string
          full_name: string
          hourly_rate: number
          id: string
          interviews: number
          knocked_out: boolean
          languages: string[]
          location: string
          match_breakdown: Json
          match_score: number
          notes: number
          phone: string
          portfolio_urls: string[]
          proposed_rate: number
          rating: number
          reject_reason: string
          skills: string[]
          stage: string
          stage_changed_at: string
          tags: string[]
          title: string
        }[]
      }
      get_mobility_trip: { Args: { p_trip: string }; Returns: Json }
      get_my_agent: { Args: Record<PropertyKey, never>; Returns: Json }
      get_or_create_referral_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_platform_assistant: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_platform_revenue: { Args: { p_days?: number }; Returns: Json }
      get_provider_clients: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          bookings: number
          client_id: string
          full_name: string
          last_at: string
          orders: number
          phone: string
          quotes: number
          spent: number
        }[]
      }
      get_provider_stats: { Args: { p_days?: number }; Returns: Json }
      get_rankings: {
        Args: { p_period?: string }
        Returns: {
          avatar_url: string
          label: string
          name: string
          rank: number
          role: string
          user_id: string
        }[]
      }
      get_receipt: { Args: { p_code: string }; Returns: Json }
      get_recommendations: {
        Args: { p_exclude?: string; p_limit?: number }
        Returns: {
          audio_url: string | null
          category_id: string | null
          condition: string
          country: string
          created_at: string
          deleted_at: string | null
          description: string | null
          featured_until: string | null
          has_variants: boolean
          id: string
          images: string[] | null
          is_active: boolean | null
          is_featured: boolean
          location: string | null
          menu_section: string | null
          min_order_qty: number
          prep_minutes: number | null
          price: number
          seller_id: string
          ship_size: string | null
          stock: number | null
          title: string
          updated_at: string
          visual_vec: string | null
          weight_kg: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "products"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_recruiting_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      get_seller_stats: {
        Args: { p_days?: number; p_seller?: string }
        Returns: Json
      }
      get_space_options: { Args: Record<PropertyKey, never>; Returns: Json }
      get_space_progress: { Args: { p_space: string }; Returns: Json }
      get_sponsored: {
        Args: { p_kind?: string; p_limit?: number }
        Returns: {
          boost_type: string
          creative_type: string
          creative_url: string
          description: string
          href: string
          id: string
          target_id: string
          title: string
        }[]
      }
      get_status_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      global_search: { Args: { p_limit?: number; p_q: string }; Returns: Json }
      handover_to_driver: {
        Args: { p_agent_code: string; p_delivery_id: string }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hit_rate_limit: {
        Args: { p_key: string; p_max: number; p_window: number }
        Returns: boolean
      }
      increment_boost_metric: {
        Args: { p_boost_id: string; p_metric?: string }
        Returns: undefined
      }
      interview_participant: { Args: { p_folder: string }; Returns: boolean }
      interview_upload_allowed: { Args: { p_folder: string }; Returns: boolean }
      invite_shop_member: {
        Args: { p_email: string; p_role?: string }
        Returns: Json
      }
      invoice_from_quote: { Args: { p_quote_id: string }; Returns: string }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_field_agent: { Args: { p_user?: string }; Returns: boolean }
      is_guest: { Args: { p_user?: string }; Returns: boolean }
      is_pickup_partner: { Args: { p_point: string }; Returns: boolean }
      is_staff: { Args: { p_team: string }; Returns: boolean }
      join_agency: { Args: { p_code: string }; Returns: Json }
      join_company: { Args: { p_token: string }; Returns: Json }
      join_group_buy: {
        Args: { p_id: string; p_quantity?: number; p_shipping_address?: string }
        Returns: Json
      }
      join_interview_room: { Args: { p_id: string }; Returns: Json }
      km_between: {
        Args: { lat1: number; lat2: number; lng1: number; lng2: number }
        Returns: number
      }
      leave_group_buy: { Args: { p_id: string }; Returns: undefined }
      ledger_counterparty: { Args: { p_type: string }; Returns: string }
      log_client_error: {
        Args: {
          p_message: string
          p_release?: string
          p_session?: string
          p_stack?: string
          p_url?: string
          p_user_agent?: string
        }
        Returns: undefined
      }
      log_experiment: {
        Args: {
          p_event: string
          p_key: string
          p_session: string
          p_variant: string
        }
        Returns: undefined
      }
      log_web_vitals: {
        Args: {
          p_connection?: string
          p_device?: string
          p_metrics: Json
          p_path: string
          p_release?: string
        }
        Returns: undefined
      }
      login_failed: { Args: { p_email: string }; Returns: Json }
      login_guard: { Args: { p_email: string }; Returns: Json }
      login_ok: { Args: Record<PropertyKey, never>; Returns: undefined }
      make_offer: {
        Args: {
          p_message?: string
          p_price: number
          p_product_id: string
          p_quantity?: number
          p_variant_id?: string
        }
        Returns: Json
      }
      mark_parcel_at_pickup: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      mask_contacts: {
        Args: { p_text: string }
        Returns: Record<string, unknown>
      }
      match_for: {
        Args: { p_answers: Json; p_job_id: string; p_user_id: string }
        Returns: Json
      }
      merchant_card: { Args: { p_merchant: string }; Returns: Json }
      merchant_invite_info: { Args: { p_code: string }; Returns: Json }
      mobility_agency_public: { Args: { p_slug: string }; Returns: Json }
      mobility_calendar: {
        Args: { p_from?: string; p_to?: string; p_vehicle: string }
        Returns: Json
      }
      mobility_commission_pct: {
        Args: { p_kind: string; p_owner: string }
        Returns: number
      }
      mobility_docs_state: { Args: { p_vehicle: string }; Returns: string }
      mobility_driver_space: { Args: Record<PropertyKey, never>; Returns: Json }
      mobility_fleet_space: { Args: Record<PropertyKey, never>; Returns: Json }
      mobility_num: {
        Args: { p_default: number; p_key: string }
        Returns: number
      }
      mobility_open_requests: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      mobility_required_docs: {
        Args: {
          v: Omit<
            Database["public"]["Tables"]["mobility_vehicles"]["Row"],
            Database["public"]["Tables"]["mobility_vehicles"]["ComputedFields"]
          >
        }
        Returns: string[]
      }
      mobility_rider_space: { Args: Record<PropertyKey, never>; Returns: Json }
      mobility_sos: {
        Args: {
          p_lat?: number
          p_lng?: number
          p_note?: string
          p_trip: string
        }
        Returns: Json
      }
      mobility_trip_inspections: { Args: { p_trip: string }; Returns: Json }
      mobility_vehicle_busy: {
        Args: { p_end: string; p_start: string; p_vehicle: string }
        Returns: boolean
      }
      mobility_vehicle_public: {
        Args: {
          p_with_plate?: boolean
          v: Omit<
            Database["public"]["Tables"]["mobility_vehicles"]["Row"],
            Database["public"]["Tables"]["mobility_vehicles"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      move_applications: {
        Args: {
          p_ids: string[]
          p_message?: string
          p_reason?: string
          p_stage: string
        }
        Returns: number
      }
      my_activity_log: {
        Args: { p_limit?: number }
        Returns: {
          at: string
          category: string
          detail: Json
          label: string
        }[]
      }
      my_agent_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      my_ambassador_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      my_applications: {
        Args: Record<PropertyKey, never>
        Returns: {
          company: string
          created_at: string
          id: string
          is_active: boolean
          job_id: string
          job_title: string
          last_message: string
          match_score: number
          next_interview: string
          pending_ai_interview: string
          proposed_rate: number
          stage: string
          stage_changed_at: string
          stage_label: string
        }[]
      }
      my_assistant_status: { Args: Record<PropertyKey, never>; Returns: Json }
      my_badges: { Args: { p_user?: string }; Returns: Json }
      my_calendar_token: { Args: { p_reset?: boolean }; Returns: string }
      my_challenges: { Args: Record<PropertyKey, never>; Returns: Json }
      my_commission: { Args: Record<PropertyKey, never>; Returns: Json }
      my_company: { Args: Record<PropertyKey, never>; Returns: Json }
      my_disputes: { Args: Record<PropertyKey, never>; Returns: Json }
      my_interviews: {
        Args: Record<PropertyKey, never>
        Returns: {
          answered: number
          company: string
          completed_at: string
          consent_at: string
          duration_min: number
          expires_at: string
          external_url: string
          id: string
          job_id: string
          job_title: string
          kind: string
          questions_count: number
          scheduled_at: string
          status: string
        }[]
      }
      my_mobility: { Args: Record<PropertyKey, never>; Returns: Json }
      my_mobility_extras: { Args: Record<PropertyKey, never>; Returns: Json }
      my_mobility_trips: { Args: Record<PropertyKey, never>; Returns: Json }
      my_payout_numbers: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          id: string
          method: string
          phone_masked: string
          usable_from: string
        }[]
      }
      my_pending_withdrawals: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount: number
          created_at: string
          id: string
          phone_masked: string
          release_at: string
        }[]
      }
      my_plan: { Args: Record<PropertyKey, never>; Returns: Json }
      my_position: {
        Args: Record<PropertyKey, never>
        Returns: Record<string, unknown>
      }
      my_security_events: {
        Args: { p_limit?: number }
        Returns: {
          created_at: string
          detail: Json
          kind: string
        }[]
      }
      my_security_status: { Args: Record<PropertyKey, never>; Returns: Json }
      my_sessions: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          current: boolean
          device: string
          id: string
          ip: string
          last_active: string
          strong: boolean
        }[]
      }
      my_staff_teams: { Args: Record<PropertyKey, never>; Returns: string[] }
      my_statement: { Args: { p_from: string; p_to: string }; Returns: Json }
      norm_tags: { Args: { p: string[] }; Returns: string[] }
      not_me: { Args: Record<PropertyKey, never>; Returns: number }
      notify_saved_searches: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      open_dispute: {
        Args: { p_description?: string; p_order_id: string; p_reason: string }
        Returns: string
      }
      order_app_due: { Args: { p_order: string }; Returns: Json }
      order_out_of_city: { Args: { p_order_id: string }; Returns: boolean }
      order_service_package: {
        Args: { p_address?: string; p_notes?: string; p_package_id: string }
        Returns: Json
      }
      pay_bill: {
        Args: { p_account_ref: string; p_amount: number; p_provider: number }
        Returns: string
      }
      pay_company_invoice: { Args: { p_invoice: string }; Returns: Json }
      pay_order_in_app: { Args: { p_order: string }; Returns: Json }
      pay_parcel_in_app: { Args: { p_track: string }; Returns: Json }
      place_order: { Args: { p: Json }; Returns: Json }
      plan_badges: {
        Args: { p_users: string[] }
        Returns: {
          plan_id: string
          user_id: string
        }[]
      }
      platform_fee: {
        Args: { p_amount: number; p_kind: string; p_seller: string }
        Returns: number
      }
      pos_sale: {
        Args: {
          p_items: Json
          p_offline_id?: string
          p_payment?: string
          p_payment_ref?: string
          p_seller?: string
          p_sold_at?: string
        }
        Returns: Json
      }
      pos_summary: {
        Args: { p_day?: string; p_seller?: string }
        Returns: Json
      }
      process_group_buys: { Args: Record<PropertyKey, never>; Returns: number }
      product_promotion: {
        Args: {
          p_product_id: string
          p_quantity?: number
          p_upcoming?: boolean
        }
        Returns: {
          discount_type: string
          discount_value: number
          end_date: string
          event_tag: string
          id: string
          min_quantity: number
          name: string
          start_date: string
        }[]
      }
      products_near: {
        Args: {
          p_lat: number
          p_limit?: number
          p_lng: number
          p_radius_km?: number
        }
        Returns: {
          distance_km: number
          product_id: string
        }[]
      }
      purchase_boost: {
        Args: {
          p_boost_type: string
          p_campaign_id?: string
          p_creative_type?: string
          p_creative_url?: string
          p_description?: string
          p_period: string
          p_target_id: string
          p_target_name: string
          p_zone_radius_km: number
        }
        Returns: string
      }
      purge_expired_personal_data: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      purge_parcel_contacts: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      quote_buyer_fees: {
        Args: { p_items: Json; p_mode?: string }
        Returns: Json
      }
      quote_delivery: {
        Args: {
          p_address_id: string
          p_items?: Json
          p_seller_id: string
          p_vehicle?: string
        }
        Returns: Json
      }
      quote_mobility: { Args: { p: Json }; Returns: Json }
      quote_parcel: {
        Args: {
          p_dropoff_address: string
          p_dropoff_lat?: number
          p_dropoff_lng?: number
          p_pickup_address: string
          p_pickup_lat?: number
          p_pickup_lng?: number
          p_vehicle?: string
        }
        Returns: Json
      }
      quote_product_price: {
        Args: { p_product_id: string; p_quantity: number; p_variant_id: string }
        Returns: number
      }
      rate_guard: {
        Args: { p_action: string; p_max: number; p_window: number }
        Returns: undefined
      }
      rate_mobility: {
        Args: { p_rating: number; p_review?: string; p_trip: string }
        Returns: undefined
      }
      rate_mobility_rider: {
        Args: { p_rating: number; p_review?: string; p_trip: string }
        Returns: undefined
      }
      re_admin_queue: { Args: Record<PropertyKey, never>; Returns: Json }
      re_admin_resolve_deal: {
        Args: {
          p_deal: string
          p_note: string
          p_to_host: number
          p_to_tenant: number
        }
        Returns: Json
      }
      re_admin_review_agency: {
        Args: { p_agency: string; p_note?: string; p_status: string }
        Returns: Json
      }
      re_admin_review_document: {
        Args: { p_doc: string; p_note?: string; p_status: string }
        Returns: Json
      }
      re_admin_review_listing: {
        Args: { p_listing: string; p_note?: string; p_status: string }
        Returns: Json
      }
      re_agency_invite: { Args: { p_role?: string }; Returns: Json }
      re_agency_public: { Args: { p_slug: string }; Returns: Json }
      re_answer_application: {
        Args: {
          p_accept: boolean
          p_app: string
          p_note?: string
          p_start?: string
        }
        Returns: Json
      }
      re_answer_deposit_return: {
        Args: { p_accept: boolean; p_deal: string; p_reason?: string }
        Returns: Json
      }
      re_answer_visit: {
        Args: {
          p_action: string
          p_at?: string
          p_note?: string
          p_visit: string
        }
        Returns: Json
      }
      re_apply: { Args: { p: Json; p_listing: string }; Returns: Json }
      re_assign_agent: {
        Args: { p_agent: string; p_listing: string }
        Returns: Json
      }
      re_boost_listing: {
        Args: { p_listing: string; p_weeks: number }
        Returns: Json
      }
      re_cancel_deal: {
        Args: { p_deal: string; p_reason?: string }
        Returns: Json
      }
      re_confirm_entry: { Args: { p_deal: string }; Returns: Json }
      re_contact: {
        Args: { p_listing: string; p_message: string }
        Returns: Json
      }
      re_daily: { Args: Record<PropertyKey, never>; Returns: Json }
      re_deal_detail: { Args: { p_deal: string }; Returns: Json }
      re_delete_alert: { Args: { p_id: string }; Returns: Json }
      re_give_notice: { Args: { p_deal: string; p_end: string }; Returns: Json }
      re_join_agency: { Args: { p_code: string }; Returns: Json }
      re_listing_public: { Args: { p_ref: string }; Returns: Json }
      re_notify_alerts: { Args: Record<PropertyKey, never>; Returns: number }
      re_num: { Args: { p_default: number; p_key: string }; Returns: number }
      re_open_dispute: {
        Args: { p_deal: string; p_reason: string }
        Returns: Json
      }
      re_owner_space: { Args: Record<PropertyKey, never>; Returns: Json }
      re_pay_deal: { Args: { p_deal: string }; Returns: Json }
      re_pay_rent: { Args: { p_deal: string }; Returns: Json }
      re_propose_deposit_return: {
        Args: { p_deal: string; p_reason?: string; p_withheld: number }
        Returns: Json
      }
      re_remove_member: { Args: { p_user: string }; Returns: Json }
      re_renew_listing: { Args: { p_listing: string }; Returns: Json }
      re_report: {
        Args: { p_details?: string; p_listing: string; p_reason: string }
        Returns: Json
      }
      re_request_visit: {
        Args: {
          p_at: string
          p_listing: string
          p_mode?: string
          p_note?: string
        }
        Returns: Json
      }
      re_save_agency: { Args: { p: Json }; Returns: Json }
      re_save_alert: {
        Args: { p_criteria: Json; p_id?: string; p_name: string }
        Returns: Json
      }
      re_save_inspection: {
        Args: { p: Json; p_deal: string; p_phase: string }
        Returns: Json
      }
      re_save_listing: { Args: { p: Json }; Returns: Json }
      re_search: { Args: { p?: Json }; Returns: Json }
      re_seeker_space: { Args: Record<PropertyKey, never>; Returns: Json }
      re_set_listing_status: {
        Args: { p_listing: string; p_status: string }
        Returns: Json
      }
      re_sign_inspection: {
        Args: {
          p_deal: string
          p_note?: string
          p_ok: boolean
          p_phase: string
        }
        Returns: Json
      }
      re_submit_document: {
        Args: { p_listing: string; p_path: string; p_type: string }
        Returns: Json
      }
      re_toggle_favorite: { Args: { p_listing: string }; Returns: Json }
      re_withdraw_application: { Args: { p_app: string }; Returns: Json }
      recommended_jobs: {
        Args: { p_limit?: number }
        Returns: {
          applied: boolean
          breakdown: Json
          budget_max: number
          budget_min: number
          company: string
          contract_type: string
          created_at: string
          deadline: string
          id: string
          location: string
          pay_period: string
          remote_mode: string
          saved: boolean
          score: number
          skills_required: string[]
          title: string
        }[]
      }
      record_consent: {
        Args: {
          p_country?: string
          p_details?: Json
          p_granted: boolean
          p_kind: string
          p_version: string
        }
        Returns: undefined
      }
      record_job_view: { Args: { p_job_id: string }; Returns: undefined }
      record_restore_drill: {
        Args: { p_backup: string; p_detail: Json; p_ok: boolean }
        Returns: string
      }
      recovery_codes_left: { Args: Record<PropertyKey, never>; Returns: number }
      redeem_loyalty_points: { Args: { p_points: number }; Returns: Json }
      refresh_risk_scores: { Args: Record<PropertyKey, never>; Returns: number }
      register_device_fp: { Args: { p_fp: string }; Returns: undefined }
      register_driver: {
        Args: {
          p_bio?: string
          p_license?: string
          p_phone?: string
          p_vehicle: string
          p_zone: string
        }
        Returns: Json
      }
      reject_quote: { Args: { p_quote_id: string }; Returns: undefined }
      remind_mobility_maintenance: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      remove_company_member: { Args: { p_user: string }; Returns: undefined }
      renew_subscriptions: { Args: Record<PropertyKey, never>; Returns: number }
      report_mobility: {
        Args: { p_reason: string; p_trip: string }
        Returns: undefined
      }
      report_off_platform: {
        Args: { p_details: string; p_order_id?: string; p_user: string }
        Returns: undefined
      }
      report_vulnerability: {
        Args: { p_contact?: string; p_details: string; p_title: string }
        Returns: string
      }
      request_driver: {
        Args: {
          p_distance_km?: number
          p_driver_id?: string
          p_order_id: string
          p_vehicle?: string
        }
        Returns: Json
      }
      request_mobility: { Args: { p: Json }; Returns: Json }
      request_return: {
        Args: {
          p_details?: string
          p_order: string
          p_photos?: string[]
          p_reason: string
        }
        Returns: string
      }
      request_service: {
        Args: {
          p_budget?: number
          p_date?: string
          p_details: string
          p_location?: string
          p_on_site?: boolean
          p_service_id: string
        }
        Returns: Json
      }
      request_visit: {
        Args: { p_at: string; p_note?: string; p_service: string }
        Returns: string
      }
      require_space: {
        Args: { p_roles: Database["public"]["Enums"]["app_role"][] }
        Returns: undefined
      }
      rescore_job: { Args: { p_job_id: string }; Returns: number }
      resolve_dispute: {
        Args: {
          p_dispute_id: string
          p_outcome: string
          p_refund?: number
          p_resolution?: string
        }
        Returns: Json
      }
      respond_offer: {
        Args: { p_action: string; p_counter_price?: number; p_offer_id: string }
        Returns: Json
      }
      respond_savings_plan: {
        Args: { p_accept: boolean; p_goal_id: string; p_reason?: string }
        Returns: Json
      }
      review_field_agent: {
        Args: { p_status: string; p_user: string }
        Returns: undefined
      }
      review_partner_application: {
        Args: {
          p_action: string
          p_id: string
          p_message?: string
          p_visit_at?: string
        }
        Returns: Json
      }
      revoke_my_session: { Args: { p_session: string }; Returns: undefined }
      revoke_other_sessions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      roles_conflict: {
        Args: {
          a: Database["public"]["Enums"]["app_role"]
          b: Database["public"]["Enums"]["app_role"]
        }
        Returns: string
      }
      room_availability: {
        Args: { p_check_in: string; p_check_out: string; p_service: string }
        Returns: number
      }
      run_job_queue: { Args: { p_max?: number }; Returns: number }
      run_product_subscriptions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      run_reconciliation: { Args: Record<PropertyKey, never>; Returns: Json }
      run_savings_autopay: { Args: Record<PropertyKey, never>; Returns: number }
      sale_fees: {
        Args: {
          p_amount: number
          p_kind: string
          p_mode?: string
          p_seller: string
        }
        Returns: Json
      }
      save_interview_answer: {
        Args: {
          p_duration: number
          p_id: string
          p_metrics: Json
          p_question_id: string
          p_transcript: string
          p_video_path: string
        }
        Returns: undefined
      }
      save_interview_scorecard: {
        Args: {
          p_complete?: boolean
          p_id: string
          p_notes?: string
          p_scorecard: Json
        }
        Returns: undefined
      }
      save_mobility_agency: { Args: { p: Json }; Returns: Json }
      save_mobility_document: {
        Args: {
          p_expires: string
          p_path: string
          p_type: string
          p_vehicle: string
        }
        Returns: string
      }
      save_mobility_inspection: {
        Args: {
          p_damages: string
          p_fuel: number
          p_km: number
          p_phase: string
          p_photos: string[]
          p_trip: string
        }
        Returns: Json
      }
      save_mobility_maintenance: { Args: { p: Json }; Returns: Json }
      save_mobility_place: {
        Args: {
          p_address: string
          p_label: string
          p_lat?: number
          p_lng?: number
        }
        Returns: Json
      }
      save_mobility_vehicle: { Args: { p: Json }; Returns: string }
      save_my_position: {
        Args: { p_lat: number; p_lng: number }
        Returns: undefined
      }
      save_search: {
        Args: { p_alert?: boolean; p_kind?: string; p_query: string }
        Returns: string
      }
      savings_reminders: { Args: Record<PropertyKey, never>; Returns: number }
      scam_signals: { Args: { p_text: string }; Returns: string[] }
      scan_new_sessions: { Args: Record<PropertyKey, never>; Returns: number }
      scan_parcel: { Args: { p_token: string }; Returns: Json }
      scan_session_changes: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      scan_shipping_label: { Args: { p_qr_token: string }; Returns: Json }
      scan_wallet_anomalies: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      schedule_interview: {
        Args: {
          p_application_id: string
          p_duration?: number
          p_expires_days?: number
          p_external_url?: string
          p_kind: string
          p_message?: string
          p_questions?: Json
          p_scheduled_at?: string
        }
        Returns: string
      }
      schedule_live: {
        Args: {
          p_description?: string
          p_duration?: number
          p_products?: string[]
          p_starts_at: string
          p_stream_url?: string
          p_title: string
        }
        Returns: string
      }
      search_by_image: {
        Args: { p_limit?: number; p_vec: number[] }
        Returns: {
          distance: number
          id: string
          images: string[]
          location: string
          price: number
          title: string
        }[]
      }
      search_mobility: {
        Args: {
          p_city?: string
          p_end?: string
          p_kind?: string
          p_lat?: number
          p_limit?: number
          p_lng?: number
          p_start?: string
          p_with_driver?: boolean
        }
        Returns: Json
      }
      search_products: {
        Args: {
          p_category_id?: string
          p_location?: string
          p_max_price?: number
          p_min_price?: number
          p_page?: number
          p_per_page?: number
          p_query?: string
          p_sort_by?: string
        }
        Returns: {
          category_id: string
          created_at: string
          description: string
          id: string
          images: string[]
          is_active: boolean
          location: string
          price: number
          rank: number
          seller_id: string
          stock: number
          title: string
        }[]
      }
      search_services: {
        Args: {
          p_category_id?: string
          p_max_price?: number
          p_min_price?: number
          p_page?: number
          p_per_page?: number
          p_query?: string
          p_sort_by?: string
        }
        Returns: {
          category_id: string
          created_at: string
          delivery_days: number
          description: string
          id: string
          images: string[]
          is_active: boolean
          price: number
          price_type: string
          provider_id: string
          rank: number
          title: string
        }[]
      }
      search_talent: {
        Args: {
          p_limit?: number
          p_location?: string
          p_min_exp?: number
          p_q?: string
          p_skills?: string[]
        }
        Returns: {
          availability: string
          avatar_url: string
          experience_years: number
          full_name: string
          hourly_rate: number
          languages: string[]
          location: string
          matched: number
          saved: boolean
          skills: string[]
          title: string
          user_id: string
        }[]
      }
      seller_decide_return: {
        Args: { p_accept: boolean; p_id: string; p_note?: string }
        Returns: undefined
      }
      seller_insights: {
        Args: { p_days?: number; p_seller?: string }
        Returns: Json
      }
      seller_today: { Args: Record<PropertyKey, never>; Returns: Json }
      semantic_search_products: {
        Args: {
          p_count?: number
          p_embedding: string
          p_min_similarity?: number
        }
        Returns: {
          id: string
          images: string[]
          location: string
          price: number
          seller_id: string
          similarity: number
          title: string
        }[]
      }
      send_email_hook: { Args: { event: Json }; Returns: Json }
      send_mobility_message: {
        Args: { p_body: string; p_trip: string }
        Returns: undefined
      }
      send_notification: {
        Args: {
          p_data?: Json
          p_message: string
          p_title: string
          p_type: string
          p_user_id: string
        }
        Returns: undefined
      }
      send_quote: {
        Args: {
          p_client_id: string
          p_duration_days?: number
          p_items: Json
          p_location?: string
          p_notes?: string
          p_on_site?: boolean
          p_request_id?: string
          p_service_id?: string
          p_start_date?: string
          p_terms?: string
          p_title: string
          p_valid_days?: number
        }
        Returns: string
      }
      send_sms_hook: { Args: { event: Json }; Returns: Json }
      services_near: {
        Args: {
          p_lat: number
          p_limit?: number
          p_lng: number
          p_radius_km?: number
        }
        Returns: {
          distance_km: number
          provider_id: string
          service_id: string
        }[]
      }
      set_assistant_pause: {
        Args: { p_conversation: string; p_minutes: number }
        Returns: undefined
      }
      set_company_member_cap: {
        Args: { p_cap: number; p_user: string }
        Returns: undefined
      }
      set_driver_photo: { Args: { p_url: string }; Returns: Json }
      set_featured: {
        Args: { p_days?: number; p_id: string; p_kind: string; p_on: boolean }
        Returns: undefined
      }
      set_mobility_presence: {
        Args: {
          p_available: boolean
          p_lat?: number
          p_lng?: number
          p_vehicle: string
        }
        Returns: undefined
      }
      set_plan_auto_renew: {
        Args: { p_on: boolean; p_plan: string }
        Returns: undefined
      }
      set_product_subscription: {
        Args: { p_action: string; p_id: string }
        Returns: undefined
      }
      set_product_visual: {
        Args: { p_product: string; p_vec: number[] }
        Returns: undefined
      }
      set_rental_long_prices: {
        Args: { p_month: number; p_vehicle: string; p_week: number }
        Returns: undefined
      }
      set_savings_autopay: {
        Args: { p_goal: string; p_on: boolean }
        Returns: undefined
      }
      set_ticket_status: {
        Args: { p_id: string; p_paid?: boolean; p_status: string }
        Returns: undefined
      }
      set_wallet_vault: { Args: { p_on: boolean }; Returns: Json }
      setting: { Args: { p_key: string }; Returns: Json }
      settle_bill: {
        Args: { p_id: string; p_ok: boolean; p_ref?: string }
        Returns: undefined
      }
      settle_driver_cash: { Args: { p_amount?: number }; Returns: Json }
      share_mobility_trip: { Args: { p_trip: string }; Returns: Json }
      ship_size_of: {
        Args: { p_category: string; p_size: string }
        Returns: string
      }
      ship_size_specs: {
        Args: { p_size: string }
        Returns: Record<string, unknown>
      }
      sign_mobility_inspection: {
        Args: {
          p_note?: string
          p_ok: boolean
          p_phase: string
          p_trip: string
        }
        Returns: Json
      }
      smart_reminders: { Args: Record<PropertyKey, never>; Returns: number }
      space_cooldown: { Args: Record<PropertyKey, never>; Returns: string }
      space_label: {
        Args: { p_role: Database["public"]["Enums"]["app_role"] }
        Returns: string
      }
      space_limit: { Args: Record<PropertyKey, never>; Returns: number }
      space_ok: {
        Args: {
          p_roles: Database["public"]["Enums"]["app_role"][]
          p_user: string
        }
        Returns: boolean
      }
      stage_label: { Args: { p_stage: string }; Returns: string }
      start_ai_interview: {
        Args: { p_consent: boolean; p_id: string }
        Returns: Json
      }
      start_delivery: { Args: { p_id: string }; Returns: Json }
      start_service: { Args: { p_order_id: string }; Returns: undefined }
      submit_data_request: {
        Args: { p_kind: string; p_message?: string }
        Returns: string
      }
      submit_delivery_proof: {
        Args: {
          p_code?: string
          p_delivery_id: string
          p_lat?: number
          p_lng?: number
          p_photo_path: string
          p_recipient?: string
          p_signature_path?: string
        }
        Returns: Json
      }
      submit_partner_application: { Args: { p_id: string }; Returns: Json }
      subscribe_fleet_pro: { Args: { p_months: number }; Returns: Json }
      subscribe_newsletter: {
        Args: { p_email: string; p_source?: string }
        Returns: Json
      }
      subscribe_plan: {
        Args: { p_months?: number; p_plan: string }
        Returns: Json
      }
      subscribe_product: {
        Args: {
          p_address?: string
          p_every_days: number
          p_first?: string
          p_product: string
          p_quantity: number
          p_variant?: string
        }
        Returns: string
      }
      suggest_delivery_vehicle: { Args: { p_items: Json }; Returns: Json }
      suggest_order_vehicle: { Args: { p_order_id: string }; Returns: Json }
      suggest_price: {
        Args: { p_category?: string; p_title: string }
        Returns: Json
      }
      support_response_stats: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      take_assistant_reply: { Args: { p_owner: string }; Returns: boolean }
      till_find_payment: {
        Args: { p_amount: number; p_seller?: string }
        Returns: Json
      }
      track_parcel: { Args: { p_track: string }; Returns: Json }
      track_product_view: {
        Args: { p_product_id: string; p_session?: string }
        Returns: undefined
      }
      track_shared_trip: { Args: { p_token: string }; Returns: Json }
      track_ticket: { Args: { p_code: string }; Returns: Json }
      trust_level: { Args: { p_user: string }; Returns: Json }
      unblock_mobility_dates: { Args: { p_block: string }; Returns: undefined }
      unsubscribe_newsletter: { Args: { p_token: string }; Returns: Json }
      update_driver_location: {
        Args: { p_delivery_id: string; p_lat: number; p_lng: number }
        Returns: undefined
      }
      update_mobility_location: {
        Args: { p_lat: number; p_lng: number; p_trip: string }
        Returns: undefined
      }
      update_shop_member_role: {
        Args: { p_member_id: string; p_role: string }
        Returns: undefined
      }
      use_recovery_code: { Args: { p_code: string }; Returns: Json }
      user_rating: {
        Args: { p_target?: string; p_user: string }
        Returns: number
      }
      ussd_savings: {
        Args: { p_pay?: boolean; p_user: string }
        Returns: string
      }
      validate_and_use_promo: {
        Args: { p_code: string; p_order_amount: number }
        Returns: Json
      }
      verify_admin_access: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      verify_agent: { Args: { p_code: string }; Returns: Json }
      verify_cron_secret: { Args: { p_secret: string }; Returns: boolean }
      verify_shop_onsite: {
        Args: { p_ok?: boolean; p_shop: string }
        Returns: undefined
      }
      verify_ussd_key: { Args: { p_key: string }; Returns: boolean }
      wallet_pay_merchant: {
        Args: { p_amount: number; p_merchant: string; p_note?: string }
        Returns: Json
      }
      watch_backups: { Args: Record<PropertyKey, never>; Returns: string }
      watch_ops: { Args: Record<PropertyKey, never>; Returns: Json }
      watch_secret_rotation: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      webhook_first_seen: {
        Args: { p_hash: string; p_provider: string }
        Returns: boolean
      }
      withdraw_partner_application: {
        Args: { p_id: string }
        Returns: undefined
      }
      withdrawal_limits: { Args: Record<PropertyKey, never>; Returns: Json }
    }
    Enums: {
      app_role:
        | "admin"
        | "buyer"
        | "seller"
        | "provider"
        | "freelance"
        | "employer"
        | "driver"
        | "support"
        | "moderator"
        | "finance"
        | "chauffeur"
        | "restaurateur"
        | "immobilier"
    }
    CompositeTypes: {
      [_ in never]: never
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
      app_role: [
        "admin",
        "buyer",
        "seller",
        "provider",
        "freelance",
        "employer",
        "driver",
        "support",
        "moderator",
        "finance",
        "chauffeur",
        "restaurateur",
        "immobilier",
      ],
    },
  },
} as const
