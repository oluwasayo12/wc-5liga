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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      agent_devices: {
        Row: {
          agent_id: string
          created_at: string
          device_id: string
          device_name: string | null
          fingerprint_hash: string | null
          id: string
          last_seen_at: string | null
          licence_end: string | null
          licence_fee: number
          licence_start: string | null
          pin_attempts: number
          pin_hash: string | null
          pin_locked_until: string | null
          pin_salt: string | null
          status: string
        }
        Insert: {
          agent_id: string
          created_at?: string
          device_id: string
          device_name?: string | null
          fingerprint_hash?: string | null
          id?: string
          last_seen_at?: string | null
          licence_end?: string | null
          licence_fee?: number
          licence_start?: string | null
          pin_attempts?: number
          pin_hash?: string | null
          pin_locked_until?: string | null
          pin_salt?: string | null
          status?: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          device_id?: string
          device_name?: string | null
          fingerprint_hash?: string | null
          id?: string
          last_seen_at?: string | null
          licence_end?: string | null
          licence_fee?: number
          licence_start?: string | null
          pin_attempts?: number
          pin_hash?: string | null
          pin_locked_until?: string | null
          pin_salt?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_devices_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_pricing: {
        Row: {
          device_licence_annual: number
          entry_cost: number
          id: string
          min_wallet_topup: number
          updated_at: string
        }
        Insert: {
          device_licence_annual?: number
          entry_cost?: number
          id?: string
          min_wallet_topup?: number
          updated_at?: string
        }
        Update: {
          device_licence_annual?: number
          entry_cost?: number
          id?: string
          min_wallet_topup?: number
          updated_at?: string
        }
        Relationships: []
      }
      agent_wallet_transactions: {
        Row: {
          agent_id: string
          amount: number
          balance_after: number
          created_at: string
          description: string | null
          id: string
          reference: string | null
          type: string
        }
        Insert: {
          agent_id: string
          amount: number
          balance_after: number
          created_at?: string
          description?: string | null
          id?: string
          reference?: string | null
          type: string
        }
        Update: {
          agent_id?: string
          amount?: number
          balance_after?: number
          created_at?: string
          description?: string | null
          id?: string
          reference?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_wallet_transactions_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agents: {
        Row: {
          address: string | null
          agent_code: string | null
          business_name: string
          contact_name: string
          created_at: string
          email: string | null
          id: string
          lga: string | null
          phone: string
          state: string | null
          status: string
          user_id: string | null
          wallet_balance: number
        }
        Insert: {
          address?: string | null
          agent_code?: string | null
          business_name: string
          contact_name: string
          created_at?: string
          email?: string | null
          id?: string
          lga?: string | null
          phone: string
          state?: string | null
          status?: string
          user_id?: string | null
          wallet_balance?: number
        }
        Update: {
          address?: string | null
          agent_code?: string | null
          business_name?: string
          contact_name?: string
          created_at?: string
          email?: string | null
          id?: string
          lga?: string | null
          phone?: string
          state?: string | null
          status?: string
          user_id?: string | null
          wallet_balance?: number
        }
        Relationships: []
      }
      api_usage_daily: {
        Row: {
          id: string
          last_request_at: string | null
          rate_limited_count: number
          request_count: number
          source: string
          usage_date: string
        }
        Insert: {
          id?: string
          last_request_at?: string | null
          rate_limited_count?: number
          request_count?: number
          source: string
          usage_date?: string
        }
        Update: {
          id?: string
          last_request_at?: string | null
          rate_limited_count?: number
          request_count?: number
          source?: string
          usage_date?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string
          created_at: string
          details: Json | null
          id: string
          target_id: string | null
          target_type: string
        }
        Insert: {
          action: string
          actor_email?: string | null
          actor_id: string
          created_at?: string
          details?: Json | null
          id?: string
          target_id?: string | null
          target_type: string
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string
          created_at?: string
          details?: Json | null
          id?: string
          target_id?: string | null
          target_type?: string
        }
        Relationships: []
      }
      data_conflicts: {
        Row: {
          created_at: string
          field: string
          gameweek_id: string | null
          id: string
          match_id: string
          notes: string | null
          player_id: string | null
          resolution_value: Json | null
          resolved_at: string | null
          resolved_by: string | null
          source_a: string
          source_b: string
          status: string
          updated_at: string
          value_a: Json | null
          value_b: Json | null
        }
        Insert: {
          created_at?: string
          field: string
          gameweek_id?: string | null
          id?: string
          match_id: string
          notes?: string | null
          player_id?: string | null
          resolution_value?: Json | null
          resolved_at?: string | null
          resolved_by?: string | null
          source_a: string
          source_b: string
          status?: string
          updated_at?: string
          value_a?: Json | null
          value_b?: Json | null
        }
        Update: {
          created_at?: string
          field?: string
          gameweek_id?: string | null
          id?: string
          match_id?: string
          notes?: string | null
          player_id?: string | null
          resolution_value?: Json | null
          resolved_at?: string | null
          resolved_by?: string | null
          source_a?: string
          source_b?: string
          status?: string
          updated_at?: string
          value_a?: Json | null
          value_b?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "data_conflicts_gameweek_id_fkey"
            columns: ["gameweek_id"]
            isOneToOne: false
            referencedRelation: "gameweeks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "data_conflicts_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      device_sessions: {
        Row: {
          agent_id: string
          auth_user_id: string | null
          created_at: string
          device_uuid: string
          ended_at: string | null
          expires_at: string
          fingerprint_hash: string | null
          id: string
          last_seen_at: string
          locked: boolean
          session_token: string
        }
        Insert: {
          agent_id: string
          auth_user_id?: string | null
          created_at?: string
          device_uuid: string
          ended_at?: string | null
          expires_at?: string
          fingerprint_hash?: string | null
          id?: string
          last_seen_at?: string
          locked?: boolean
          session_token: string
        }
        Update: {
          agent_id?: string
          auth_user_id?: string | null
          created_at?: string
          device_uuid?: string
          ended_at?: string | null
          expires_at?: string
          fingerprint_hash?: string | null
          id?: string
          last_seen_at?: string
          locked?: boolean
          session_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_sessions_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_sessions_device_uuid_fkey"
            columns: ["device_uuid"]
            isOneToOne: false
            referencedRelation: "agent_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      entries: {
        Row: {
          agent_id: string | null
          created_at: string
          customer_phone: string | null
          device_id: string | null
          gameweek_id: string
          id: string
          match_day_date: string | null
          players: Json
          rank: number | null
          receipt_printed: boolean
          receipt_sms_sent: boolean
          round_type: string | null
          ticket_number: string | null
          total_points: number | null
          user_id: string
        }
        Insert: {
          agent_id?: string | null
          created_at?: string
          customer_phone?: string | null
          device_id?: string | null
          gameweek_id: string
          id?: string
          match_day_date?: string | null
          players?: Json
          rank?: number | null
          receipt_printed?: boolean
          receipt_sms_sent?: boolean
          round_type?: string | null
          ticket_number?: string | null
          total_points?: number | null
          user_id: string
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          customer_phone?: string | null
          device_id?: string | null
          gameweek_id?: string
          id?: string
          match_day_date?: string | null
          players?: Json
          rank?: number | null
          receipt_printed?: boolean
          receipt_sms_sent?: boolean
          round_type?: string | null
          ticket_number?: string | null
          total_points?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "entries_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entries_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "agent_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entries_gameweek_id_fkey"
            columns: ["gameweek_id"]
            isOneToOne: false
            referencedRelation: "gameweeks"
            referencedColumns: ["id"]
          },
        ]
      }
      gameweeks: {
        Row: {
          deadline: string
          gw_number: number
          id: string
          is_wc: boolean | null
          league: string
          match_day_date: string | null
          nation_limit: number | null
          round_type: string | null
          season: string
          status: string
        }
        Insert: {
          deadline: string
          gw_number: number
          id?: string
          is_wc?: boolean | null
          league: string
          match_day_date?: string | null
          nation_limit?: number | null
          round_type?: string | null
          season: string
          status?: string
        }
        Update: {
          deadline?: string
          gw_number?: number
          id?: string
          is_wc?: boolean | null
          league?: string
          match_day_date?: string | null
          nation_limit?: number | null
          round_type?: string | null
          season?: string
          status?: string
        }
        Relationships: []
      }
      matches: {
        Row: {
          away_score: number | null
          away_team: string
          external_id: string | null
          gameweek: number | null
          home_score: number | null
          home_team: string
          id: string
          kickoff_time: string
          last_updated: string
          league: string
          season: string
          status: string
        }
        Insert: {
          away_score?: number | null
          away_team: string
          external_id?: string | null
          gameweek?: number | null
          home_score?: number | null
          home_team: string
          id?: string
          kickoff_time: string
          last_updated?: string
          league: string
          season: string
          status?: string
        }
        Update: {
          away_score?: number | null
          away_team?: string
          external_id?: string | null
          gameweek?: number | null
          home_score?: number | null
          home_team?: string
          id?: string
          kickoff_time?: string
          last_updated?: string
          league?: string
          season?: string
          status?: string
        }
        Relationships: []
      }
      nations: {
        Row: {
          eliminated_at: string | null
          eliminated_at_round: string | null
          fifa_code: string
          flag_emoji: string | null
          group_name: string | null
          id: string
          is_eliminated: boolean | null
          name: string
        }
        Insert: {
          eliminated_at?: string | null
          eliminated_at_round?: string | null
          fifa_code: string
          flag_emoji?: string | null
          group_name?: string | null
          id?: string
          is_eliminated?: boolean | null
          name: string
        }
        Update: {
          eliminated_at?: string | null
          eliminated_at_round?: string | null
          fifa_code?: string
          flag_emoji?: string | null
          group_name?: string | null
          id?: string
          is_eliminated?: boolean | null
          name?: string
        }
        Relationships: []
      }
      normalisation_log: {
        Row: {
          created_at: string
          field: string
          gameweek_id: string | null
          id: string
          match_id: string
          player_id: string | null
          reason: string
          value_chosen: Json | null
          values_seen: Json
        }
        Insert: {
          created_at?: string
          field: string
          gameweek_id?: string | null
          id?: string
          match_id: string
          player_id?: string | null
          reason: string
          value_chosen?: Json | null
          values_seen?: Json
        }
        Update: {
          created_at?: string
          field?: string
          gameweek_id?: string | null
          id?: string
          match_id?: string
          player_id?: string | null
          reason?: string
          value_chosen?: Json | null
          values_seen?: Json
        }
        Relationships: [
          {
            foreignKeyName: "normalisation_log_gameweek_id_fkey"
            columns: ["gameweek_id"]
            isOneToOne: false
            referencedRelation: "gameweeks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "normalisation_log_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_force_actions: {
        Row: {
          action: string
          completed_at: string | null
          error_message: string | null
          gameweek_id: string | null
          id: string
          match_id: string | null
          picked_up_at: string | null
          requested_at: string
          requested_by: string
          status: string
        }
        Insert: {
          action: string
          completed_at?: string | null
          error_message?: string | null
          gameweek_id?: string | null
          id?: string
          match_id?: string | null
          picked_up_at?: string | null
          requested_at?: string
          requested_by: string
          status?: string
        }
        Update: {
          action?: string
          completed_at?: string | null
          error_message?: string | null
          gameweek_id?: string | null
          id?: string
          match_id?: string | null
          picked_up_at?: string | null
          requested_at?: string
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_force_actions_gameweek_id_fkey"
            columns: ["gameweek_id"]
            isOneToOne: false
            referencedRelation: "gameweeks"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_runs: {
        Row: {
          completed_at: string | null
          duration_ms: number | null
          entries_scored: number
          error_message: string | null
          gameweek: number | null
          id: string
          league: string | null
          match_id: string | null
          players_updated: number
          run_type: string
          sources_attempted: Json
          sources_succeeded: Json
          started_at: string
          status: string
        }
        Insert: {
          completed_at?: string | null
          duration_ms?: number | null
          entries_scored?: number
          error_message?: string | null
          gameweek?: number | null
          id?: string
          league?: string | null
          match_id?: string | null
          players_updated?: number
          run_type: string
          sources_attempted?: Json
          sources_succeeded?: Json
          started_at?: string
          status?: string
        }
        Update: {
          completed_at?: string | null
          duration_ms?: number | null
          entries_scored?: number
          error_message?: string | null
          gameweek?: number | null
          id?: string
          league?: string | null
          match_id?: string | null
          players_updated?: number
          run_type?: string
          sources_attempted?: Json
          sources_succeeded?: Json
          started_at?: string
          status?: string
        }
        Relationships: []
      }
      player_match_stats: {
        Row: {
          advancement_bonus: boolean
          assists: number
          clean_sheet: boolean
          created_at: string
          gameweek_id: string
          goals: number
          goals_conceded: number
          id: string
          man_of_match: boolean
          minutes_played: number
          own_goals: number
          penalty_misses: number
          penalty_saves: number
          player_id: string
          red_cards: number
          saves: number
          shootout_saves: number
          updated_at: string
          yellow_cards: number
        }
        Insert: {
          advancement_bonus?: boolean
          assists?: number
          clean_sheet?: boolean
          created_at?: string
          gameweek_id: string
          goals?: number
          goals_conceded?: number
          id?: string
          man_of_match?: boolean
          minutes_played?: number
          own_goals?: number
          penalty_misses?: number
          penalty_saves?: number
          player_id: string
          red_cards?: number
          saves?: number
          shootout_saves?: number
          updated_at?: string
          yellow_cards?: number
        }
        Update: {
          advancement_bonus?: boolean
          assists?: number
          clean_sheet?: boolean
          created_at?: string
          gameweek_id?: string
          goals?: number
          goals_conceded?: number
          id?: string
          man_of_match?: boolean
          minutes_played?: number
          own_goals?: number
          penalty_misses?: number
          penalty_saves?: number
          player_id?: string
          red_cards?: number
          saves?: number
          shootout_saves?: number
          updated_at?: string
          yellow_cards?: number
        }
        Relationships: [
          {
            foreignKeyName: "player_match_stats_gameweek_id_fkey"
            columns: ["gameweek_id"]
            isOneToOne: false
            referencedRelation: "gameweeks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_match_stats_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      players: {
        Row: {
          club: string
          eliminated_at_round: string | null
          id: string
          is_active: boolean | null
          is_eliminated: boolean | null
          league: string
          name: string
          nationality: string | null
          opta_id: string | null
          position: string
        }
        Insert: {
          club: string
          eliminated_at_round?: string | null
          id?: string
          is_active?: boolean | null
          is_eliminated?: boolean | null
          league: string
          name: string
          nationality?: string | null
          opta_id?: string | null
          position: string
        }
        Update: {
          club?: string
          eliminated_at_round?: string | null
          id?: string
          is_active?: boolean | null
          is_eliminated?: boolean | null
          league?: string
          name?: string
          nationality?: string | null
          opta_id?: string | null
          position?: string
        }
        Relationships: []
      }
      prize_payments: {
        Row: {
          created_at: string
          entry_id: string
          gameweek_id: string
          id: string
          paid_at: string | null
          payment_status: string
          prize_amount: number
          rank: number
          user_id: string
        }
        Insert: {
          created_at?: string
          entry_id: string
          gameweek_id: string
          id?: string
          paid_at?: string | null
          payment_status?: string
          prize_amount?: number
          rank: number
          user_id: string
        }
        Update: {
          created_at?: string
          entry_id?: string
          gameweek_id?: string
          id?: string
          paid_at?: string | null
          payment_status?: string
          prize_amount?: number
          rank?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prize_payments_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prize_payments_gameweek_id_fkey"
            columns: ["gameweek_id"]
            isOneToOne: false
            referencedRelation: "gameweeks"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          is_suspended: boolean
          notification_preferences: Json
          phone: string | null
          wallet_balance: number | null
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id: string
          is_suspended?: boolean
          notification_preferences?: Json
          phone?: string | null
          wallet_balance?: number | null
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          is_suspended?: boolean
          notification_preferences?: Json
          phone?: string | null
          wallet_balance?: number | null
        }
        Relationships: []
      }
      raw_player_stats: {
        Row: {
          advancement_bonus: boolean | null
          assists: number
          clean_sheet: boolean
          club: string | null
          collected_at: string
          gameweek: number | null
          goals: number
          goals_conceded: number
          id: string
          is_final: boolean
          league: string | null
          man_of_match: boolean | null
          match_id: string
          mins_played: number
          own_goals: number
          penalty_misses: number
          penalty_saves: number
          player_id: string | null
          player_name: string | null
          raw_json: Json | null
          red_cards: number
          saves: number
          season: string | null
          source: string
          source_priority: number
          wc_bonus_points: number | null
          yellow_cards: number
        }
        Insert: {
          advancement_bonus?: boolean | null
          assists?: number
          clean_sheet?: boolean
          club?: string | null
          collected_at?: string
          gameweek?: number | null
          goals?: number
          goals_conceded?: number
          id?: string
          is_final?: boolean
          league?: string | null
          man_of_match?: boolean | null
          match_id: string
          mins_played?: number
          own_goals?: number
          penalty_misses?: number
          penalty_saves?: number
          player_id?: string | null
          player_name?: string | null
          raw_json?: Json | null
          red_cards?: number
          saves?: number
          season?: string | null
          source: string
          source_priority: number
          wc_bonus_points?: number | null
          yellow_cards?: number
        }
        Update: {
          advancement_bonus?: boolean | null
          assists?: number
          clean_sheet?: boolean
          club?: string | null
          collected_at?: string
          gameweek?: number | null
          goals?: number
          goals_conceded?: number
          id?: string
          is_final?: boolean
          league?: string | null
          man_of_match?: boolean | null
          match_id?: string
          mins_played?: number
          own_goals?: number
          penalty_misses?: number
          penalty_saves?: number
          player_id?: string | null
          player_name?: string | null
          raw_json?: Json | null
          red_cards?: number
          saves?: number
          season?: string | null
          source?: string
          source_priority?: number
          wc_bonus_points?: number | null
          yellow_cards?: number
        }
        Relationships: [
          {
            foreignKeyName: "raw_player_stats_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          can_create: boolean
          can_delete: boolean
          can_edit: boolean
          can_view: boolean
          id: string
          role_name: string
          section: string
        }
        Insert: {
          can_create?: boolean
          can_delete?: boolean
          can_edit?: boolean
          can_view?: boolean
          id?: string
          role_name: string
          section: string
        }
        Update: {
          can_create?: boolean
          can_delete?: boolean
          can_edit?: boolean
          can_view?: boolean
          id?: string
          role_name?: string
          section?: string
        }
        Relationships: []
      }
      scores: {
        Row: {
          entry_id: string
          gameweek_id: string
          id: string
          player_id: string
          points_breakdown: Json | null
          total_points: number | null
          wc_bonus_points: number | null
        }
        Insert: {
          entry_id: string
          gameweek_id: string
          id?: string
          player_id: string
          points_breakdown?: Json | null
          total_points?: number | null
          wc_bonus_points?: number | null
        }
        Update: {
          entry_id?: string
          gameweek_id?: string
          id?: string
          player_id?: string
          points_breakdown?: Json | null
          total_points?: number | null
          wc_bonus_points?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "scores_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scores_gameweek_id_fkey"
            columns: ["gameweek_id"]
            isOneToOne: false
            referencedRelation: "gameweeks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scores_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      terminal_customer_sessions: {
        Row: {
          agent_id: string
          amount_charged: number
          amount_refunded: number
          created_at: string
          credits_purchased: number
          credits_used: number
          customer_phone: string | null
          device_session_id: string
          device_uuid: string
          ended_at: string | null
          gameweek_id: string
          id: string
          league: string
          status: string
        }
        Insert: {
          agent_id: string
          amount_charged: number
          amount_refunded?: number
          created_at?: string
          credits_purchased: number
          credits_used?: number
          customer_phone?: string | null
          device_session_id: string
          device_uuid: string
          ended_at?: string | null
          gameweek_id: string
          id?: string
          league: string
          status?: string
        }
        Update: {
          agent_id?: string
          amount_charged?: number
          amount_refunded?: number
          created_at?: string
          credits_purchased?: number
          credits_used?: number
          customer_phone?: string | null
          device_session_id?: string
          device_uuid?: string
          ended_at?: string | null
          gameweek_id?: string
          id?: string
          league?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "terminal_customer_sessions_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "terminal_customer_sessions_device_session_id_fkey"
            columns: ["device_session_id"]
            isOneToOne: false
            referencedRelation: "device_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "terminal_customer_sessions_device_uuid_fkey"
            columns: ["device_uuid"]
            isOneToOne: false
            referencedRelation: "agent_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "terminal_customer_sessions_gameweek_id_fkey"
            columns: ["gameweek_id"]
            isOneToOne: false
            referencedRelation: "gameweeks"
            referencedColumns: ["id"]
          },
        ]
      }
      unmatched_players: {
        Row: {
          closest_distance: number | null
          closest_player_id: string | null
          closest_player_name: string | null
          external_player_id: string | null
          first_seen_at: string
          id: string
          last_seen_at: string
          league: string | null
          match_id: string | null
          occurrences: number
          raw_club: string | null
          raw_name: string
          resolved: boolean
          resolved_at: string | null
          resolved_by: string | null
          resolved_player_id: string | null
          season: string | null
          source: string
        }
        Insert: {
          closest_distance?: number | null
          closest_player_id?: string | null
          closest_player_name?: string | null
          external_player_id?: string | null
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          league?: string | null
          match_id?: string | null
          occurrences?: number
          raw_club?: string | null
          raw_name: string
          resolved?: boolean
          resolved_at?: string | null
          resolved_by?: string | null
          resolved_player_id?: string | null
          season?: string | null
          source: string
        }
        Update: {
          closest_distance?: number | null
          closest_player_id?: string | null
          closest_player_name?: string | null
          external_player_id?: string | null
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          league?: string | null
          match_id?: string | null
          occurrences?: number
          raw_club?: string | null
          raw_name?: string
          resolved?: boolean
          resolved_at?: string | null
          resolved_by?: string | null
          resolved_player_id?: string | null
          season?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "unmatched_players_closest_player_id_fkey"
            columns: ["closest_player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unmatched_players_resolved_player_id_fkey"
            columns: ["resolved_player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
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
      wallet_transactions: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          description: string
          id: string
          reference: string | null
          type: string
          user_id: string
        }
        Insert: {
          amount?: number
          balance_after?: number
          created_at?: string
          description?: string
          id?: string
          reference?: string | null
          type?: string
          user_id: string
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          description?: string
          id?: string
          reference?: string | null
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      wc_match_day_config: {
        Row: {
          active_nations: Json | null
          fixture_summary: string | null
          gameweek_id: string | null
          id: string
          match_day_label: string | null
          match_day_number: number
          nation_limit: number
          prize_pool: number | null
        }
        Insert: {
          active_nations?: Json | null
          fixture_summary?: string | null
          gameweek_id?: string | null
          id?: string
          match_day_label?: string | null
          match_day_number: number
          nation_limit?: number
          prize_pool?: number | null
        }
        Update: {
          active_nations?: Json | null
          fixture_summary?: string | null
          gameweek_id?: string | null
          id?: string
          match_day_label?: string | null
          match_day_number?: number
          nation_limit?: number
          prize_pool?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "wc_match_day_config_gameweek_id_fkey"
            columns: ["gameweek_id"]
            isOneToOne: true
            referencedRelation: "gameweeks"
            referencedColumns: ["id"]
          },
        ]
      }
      wc_tournament_standings: {
        Row: {
          best_match_day_id: string | null
          best_match_day_score: number | null
          id: string
          knockout_points: number | null
          last_updated_at: string | null
          match_days_played: number | null
          total_points: number | null
          user_id: string | null
        }
        Insert: {
          best_match_day_id?: string | null
          best_match_day_score?: number | null
          id?: string
          knockout_points?: number | null
          last_updated_at?: string | null
          match_days_played?: number | null
          total_points?: number | null
          user_id?: string | null
        }
        Update: {
          best_match_day_id?: string | null
          best_match_day_score?: number | null
          id?: string
          knockout_points?: number | null
          last_updated_at?: string | null
          match_days_played?: number | null
          total_points?: number | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wc_tournament_standings_best_match_day_id_fkey"
            columns: ["best_match_day_id"]
            isOneToOne: false
            referencedRelation: "gameweeks"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_force_end_device_session: {
        Args: { _session_id: string }
        Returns: {
          agent_new_balance: number
          customer_session_ended: boolean
          refunded: number
        }[]
      }
      agent_activate_device: {
        Args: { _agent_id: string; _device_name: string }
        Returns: {
          device_id: string
          licence_end: string
          new_balance: number
        }[]
      }
      agent_renew_device: {
        Args: { _device_uuid: string }
        Returns: {
          licence_end: string
          new_balance: number
        }[]
      }
      agent_topup_wallet: {
        Args: {
          _agent_id: string
          _amount: number
          _description?: string
          _reference?: string
        }
        Returns: number
      }
      agent_update_device: {
        Args: { _device_uuid: string; _new_name?: string; _new_status?: string }
        Returns: undefined
      }
      claim_agent_account: {
        Args: { _phone: string }
        Returns: {
          agent_id: string
          claimed: boolean
          status: string
        }[]
      }
      deduct_entry_fee: {
        Args: { p_amount?: number; p_user_id: string }
        Returns: number
      }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      get_agent_protected_fields: {
        Args: { _agent_id: string }
        Returns: {
          agent_code: string
          status: string
          user_id: string
          wallet_balance: number
        }[]
      }
      get_entry_protected_fields: {
        Args: { _entry_id: string }
        Returns: {
          agent_id: string
          gameweek_id: string
          players: Json
          rank: number
          ticket_number: string
          total_points: number
          user_id: string
        }[]
      }
      get_protected_profile_fields: {
        Args: { _user_id: string }
        Returns: {
          is_suspended: boolean
          wallet_balance: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      terminal_create_session: {
        Args: {
          _agent_id: string
          _auth_user_id: string
          _device_uuid: string
          _fingerprint: string
        }
        Returns: {
          expires_at: string
          session_token: string
        }[]
      }
      terminal_end_customer_session: {
        Args: { _customer_session_id: string; _token: string }
        Returns: {
          credits_purchased: number
          credits_used: number
          new_balance: number
          refunded: number
        }[]
      }
      terminal_end_session: { Args: { _token: string }; Returns: undefined }
      terminal_heartbeat: {
        Args: { _token: string }
        Returns: {
          agent_code: string
          agent_id: string
          business_name: string
          device_id: string
          device_uuid: string
          licence_end: string
          locked: boolean
          ok: boolean
          reason: string
          wallet_balance: number
        }[]
      }
      terminal_session_for_token: {
        Args: { _token: string }
        Returns: {
          agent_id: string
          device_uuid: string
          locked: boolean
          session_id: string
        }[]
      }
      terminal_set_locked: {
        Args: { _locked: boolean; _token: string }
        Returns: undefined
      }
      terminal_set_pin: {
        Args: { _device_uuid: string; _pin: string }
        Returns: undefined
      }
      terminal_start_customer_session: {
        Args: { _credits: number; _gameweek_id: string; _token: string }
        Returns: {
          amount_charged: number
          customer_session_id: string
          deadline: string
          gw_number: number
          league: string
          new_balance: number
        }[]
      }
      terminal_submit_ticket: {
        Args: {
          _customer_phone: string
          _customer_session_id: string
          _player_ids: string[]
          _token: string
        }
        Returns: {
          credits_remaining: number
          entry_id: string
          players: Json
          ticket_number: string
        }[]
      }
      terminal_unlock_with_pin: {
        Args: { _pin: string; _token: string }
        Returns: {
          ok: boolean
          reason: string
        }[]
      }
      terminal_verify: {
        Args: {
          _agent_code: string
          _device_id: string
          _fingerprint: string
          _pin: string
        }
        Returns: {
          agent_code: string
          agent_id: string
          attempts_left: number
          business_name: string
          device_uuid: string
          fingerprint_changed: boolean
          locked_until: string
          needs_pin_setup: boolean
          ok: boolean
          reason: string
          wallet_balance: number
        }[]
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user" | "super_admin" | "agent"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      app_role: ["admin", "moderator", "user", "super_admin", "agent"],
    },
  },
} as const
