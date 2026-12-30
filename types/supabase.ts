export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      daily_pick_sets: {
        Row: {
          pick_date: string
          started_at: string
          status: string
          user_id: string
        }
        Insert: {
          pick_date: string
          started_at?: string
          status?: string
          user_id: string
        }
        Update: {
          pick_date?: string
          started_at?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      daily_picks: {
        Row: {
          influence_ids: number[]
          model: string | null
          pick_date: string
          position: number
          reason: string
          tmdb_movie_id: number
          user_id: string
        }
        Insert: {
          influence_ids?: number[]
          model?: string | null
          pick_date: string
          position: number
          reason: string
          tmdb_movie_id: number
          user_id: string
        }
        Update: {
          influence_ids?: number[]
          model?: string | null
          pick_date?: string
          position?: number
          reason?: string
          tmdb_movie_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_picks_user_id_pick_date_fkey"
            columns: ["user_id", "pick_date"]
            isOneToOne: false
            referencedRelation: "daily_pick_sets"
            referencedColumns: ["user_id", "pick_date"]
          },
        ]
      }
      finished_card_ops: {
        Row: {
          finished_at: string
          op_id: string
          user_id: string
        }
        Insert: {
          finished_at?: string
          op_id: string
          user_id: string
        }
        Update: {
          finished_at?: string
          op_id?: string
          user_id?: string
        }
        Relationships: []
      }
      movie_night_cards: {
        Row: {
          night_id: string
          rank: number
          tmdb_movie_id: number
        }
        Insert: {
          night_id: string
          rank: number
          tmdb_movie_id: number
        }
        Update: {
          night_id?: string
          rank?: number
          tmdb_movie_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "movie_night_cards_night_id_fkey"
            columns: ["night_id"]
            isOneToOne: false
            referencedRelation: "movie_nights"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movie_night_cards_tmdb_movie_id_fkey"
            columns: ["tmdb_movie_id"]
            isOneToOne: false
            referencedRelation: "movies_cache"
            referencedColumns: ["tmdb_movie_id"]
          },
        ]
      }
      movie_night_votes: {
        Row: {
          created_at: string
          liked: boolean
          night_id: string
          tmdb_movie_id: number
          user_id: string
        }
        Insert: {
          created_at?: string
          liked: boolean
          night_id: string
          tmdb_movie_id: number
          user_id: string
        }
        Update: {
          created_at?: string
          liked?: boolean
          night_id?: string
          tmdb_movie_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "movie_night_votes_night_id_fkey"
            columns: ["night_id"]
            isOneToOne: false
            referencedRelation: "movie_nights"
            referencedColumns: ["id"]
          },
        ]
      }
      movie_nights: {
        Row: {
          code: string
          created_at: string
          guest_id: string | null
          host_id: string
          id: string
          matched_tmdb_id: number | null
          status: string
        }
        Insert: {
          code: string
          created_at?: string
          guest_id?: string | null
          host_id: string
          id?: string
          matched_tmdb_id?: number | null
          status?: string
        }
        Update: {
          code?: string
          created_at?: string
          guest_id?: string | null
          host_id?: string
          id?: string
          matched_tmdb_id?: number | null
          status?: string
        }
        Relationships: []
      }
      movies_cache: {
        Row: {
          cached_at: string
          director: string | null
          embedding: string | null
          genre: string | null
          mpa_rating: string | null
          original_language: string | null
          pool_rank: number | null
          popularity: number | null
          poster_url: string | null
          release_date: string | null
          source_tier: string | null
          synopsis: string | null
          title: string
          tmdb_movie_id: number
          top_actors: string[]
          trailer_key: string | null
          updated_at: string
          vote_average: number | null
          vote_count: number | null
          watch_providers: Json | null
          watch_providers_fetched_at: string | null
          year: number | null
        }
        Insert: {
          cached_at?: string
          director?: string | null
          embedding?: string | null
          genre?: string | null
          mpa_rating?: string | null
          original_language?: string | null
          pool_rank?: number | null
          popularity?: number | null
          poster_url?: string | null
          release_date?: string | null
          source_tier?: string | null
          synopsis?: string | null
          title: string
          tmdb_movie_id: number
          top_actors?: string[]
          trailer_key?: string | null
          updated_at?: string
          vote_average?: number | null
          vote_count?: number | null
          watch_providers?: Json | null
          watch_providers_fetched_at?: string | null
          year?: number | null
        }
        Update: {
          cached_at?: string
          director?: string | null
          embedding?: string | null
          genre?: string | null
          mpa_rating?: string | null
          original_language?: string | null
          pool_rank?: number | null
          popularity?: number | null
          poster_url?: string | null
          release_date?: string | null
          source_tier?: string | null
          synopsis?: string | null
          title?: string
          tmdb_movie_id?: number
          top_actors?: string[]
          trailer_key?: string | null
          updated_at?: string
          vote_average?: number | null
          vote_count?: number | null
          watch_providers?: Json | null
          watch_providers_fetched_at?: string | null
          year?: number | null
        }
        Relationships: []
      }
      night_members: {
        Row: {
          account: string | null
          guest_hash: string | null
          id: string
          joined_at: string
          nickname: string
          room: string
          votes: boolean[]
        }
        Insert: {
          account?: string | null
          guest_hash?: string | null
          id?: string
          joined_at?: string
          nickname: string
          room: string
          votes?: boolean[]
        }
        Update: {
          account?: string | null
          guest_hash?: string | null
          id?: string
          joined_at?: string
          nickname?: string
          room?: string
          votes?: boolean[]
        }
        Relationships: [
          {
            foreignKeyName: "night_members_room_fkey"
            columns: ["room"]
            isOneToOne: false
            referencedRelation: "night_rooms"
            referencedColumns: ["code"]
          },
        ]
      }
      night_rooms: {
        Row: {
          code: string
          created_at: string
          deck: number[]
          genres: string[]
          host_id: string
          phase: string
          ratings: string[]
          rule: string
          winner: number | null
        }
        Insert: {
          code: string
          created_at?: string
          deck?: number[]
          genres?: string[]
          host_id: string
          phase?: string
          ratings?: string[]
          rule: string
          winner?: number | null
        }
        Update: {
          code?: string
          created_at?: string
          deck?: number[]
          genres?: string[]
          host_id?: string
          phase?: string
          ratings?: string[]
          rule?: string
          winner?: number | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          cinema_dna: Json | null
          created_at: string | null
          digest_opt_in: boolean
          dna_generated_at: string | null
          id: string
          name: string | null
        }
        Insert: {
          cinema_dna?: Json | null
          created_at?: string | null
          digest_opt_in?: boolean
          dna_generated_at?: string | null
          id: string
          name?: string | null
        }
        Update: {
          cinema_dna?: Json | null
          created_at?: string | null
          digest_opt_in?: boolean
          dna_generated_at?: string | null
          id?: string
          name?: string | null
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          count: number | null
          key: string
          window_start: string | null
        }
        Insert: {
          count?: number | null
          key: string
          window_start?: string | null
        }
        Update: {
          count?: number | null
          key?: string
          window_start?: string | null
        }
        Relationships: []
      }
      recommendations_log: {
        Row: {
          created_at: string
          engine: string
          id: string
          movie_title: string | null
          output_tokens: number | null
          prompt_tokens: number | null
          reason: string | null
          tmdb_movie_id: number | null
          user_id: string
        }
        Insert: {
          created_at?: string
          engine?: string
          id?: string
          movie_title?: string | null
          output_tokens?: number | null
          prompt_tokens?: number | null
          reason?: string | null
          tmdb_movie_id?: number | null
          user_id: string
        }
        Update: {
          created_at?: string
          engine?: string
          id?: string
          movie_title?: string | null
          output_tokens?: number | null
          prompt_tokens?: number | null
          reason?: string | null
          tmdb_movie_id?: number | null
          user_id?: string
        }
        Relationships: []
      }
      shared_recommendations: {
        Row: {
          created_at: string
          dna: Json | null
          id: string
          kind: string
          movie_title: string
          movie_year: number | null
          poster_url: string | null
          reason: string | null
          tmdb_movie_id: number
          user_id: string
        }
        Insert: {
          created_at?: string
          dna?: Json | null
          id?: string
          kind?: string
          movie_title: string
          movie_year?: number | null
          poster_url?: string | null
          reason?: string | null
          tmdb_movie_id: number
          user_id: string
        }
        Update: {
          created_at?: string
          dna?: Json | null
          id?: string
          kind?: string
          movie_title?: string
          movie_year?: number | null
          poster_url?: string | null
          reason?: string | null
          tmdb_movie_id?: number
          user_id?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          current_period_end: string | null
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          current_period_end?: string | null
          status?: string
          stripe_customer_id: string
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          current_period_end?: string | null
          status?: string
          stripe_customer_id?: string
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      swipe_events: {
        Row: {
          action: Database["public"]["Enums"]["swipe_action"]
          client_op_id: string | null
          created_at: string
          id: string
          movie_director: string | null
          movie_genre: string | null
          movie_synopsis: string | null
          movie_title: string | null
          movie_year: number | null
          poster_url: string | null
          recommendation_reason: string | null
          score: number | null
          source: string | null
          tmdb_movie_id: number
          undo_snapshot: Json | null
          user_id: string
        }
        Insert: {
          action: Database["public"]["Enums"]["swipe_action"]
          client_op_id?: string | null
          created_at?: string
          id?: string
          movie_director?: string | null
          movie_genre?: string | null
          movie_synopsis?: string | null
          movie_title?: string | null
          movie_year?: number | null
          poster_url?: string | null
          recommendation_reason?: string | null
          score?: number | null
          source?: string | null
          tmdb_movie_id: number
          undo_snapshot?: Json | null
          user_id: string
        }
        Update: {
          action?: Database["public"]["Enums"]["swipe_action"]
          client_op_id?: string | null
          created_at?: string
          id?: string
          movie_director?: string | null
          movie_genre?: string | null
          movie_synopsis?: string | null
          movie_title?: string | null
          movie_year?: number | null
          poster_url?: string | null
          recommendation_reason?: string | null
          score?: number | null
          source?: string | null
          tmdb_movie_id?: number
          undo_snapshot?: Json | null
          user_id?: string
        }
        Relationships: []
      }
      swipe_states: {
        Row: {
          id: string
          latest_action: Database["public"]["Enums"]["swipe_action"]
          score: number | null
          tmdb_movie_id: number
          updated_at: string
          user_id: string
        }
        Insert: {
          id?: string
          latest_action: Database["public"]["Enums"]["swipe_action"]
          score?: number | null
          tmdb_movie_id: number
          updated_at?: string
          user_id: string
        }
        Update: {
          id?: string
          latest_action?: Database["public"]["Enums"]["swipe_action"]
          score?: number | null
          tmdb_movie_id?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      taste_cards: {
        Row: {
          card: Json | null
          id: string
          revision: string
          updated_at: string
          user_id: string
        }
        Insert: {
          card?: Json | null
          id?: string
          revision?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          card?: Json | null
          id?: string
          revision?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_movie_queue: {
        Row: {
          consumed_at: string | null
          created_at: string
          discarded_at: string | null
          id: string
          queue_rank: number
          source_tier: string | null
          tmdb_movie_id: number
          user_id: string
        }
        Insert: {
          consumed_at?: string | null
          created_at?: string
          discarded_at?: string | null
          id?: string
          queue_rank: number
          source_tier?: string | null
          tmdb_movie_id: number
          user_id: string
        }
        Update: {
          consumed_at?: string | null
          created_at?: string
          discarded_at?: string | null
          id?: string
          queue_rank?: number
          source_tier?: string | null
          tmdb_movie_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_movie_queue_tmdb_movie_id_fkey"
            columns: ["tmdb_movie_id"]
            isOneToOne: false
            referencedRelation: "movies_cache"
            referencedColumns: ["tmdb_movie_id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          genres: number[]
          min_vote: number | null
          mpa_ratings: string[]
          updated_at: string
          user_id: string
          year_from: number | null
          year_to: number | null
        }
        Insert: {
          genres?: number[]
          min_vote?: number | null
          mpa_ratings?: string[]
          updated_at?: string
          user_id: string
          year_from?: number | null
          year_to?: number | null
        }
        Update: {
          genres?: number[]
          min_vote?: number | null
          mpa_ratings?: string[]
          updated_at?: string
          user_id?: string
          year_from?: number | null
          year_to?: number | null
        }
        Relationships: []
      }
      watchlists: {
        Row: {
          created_at: string | null
          id: string
          movie_director: string | null
          movie_genre: string | null
          movie_synopsis: string | null
          movie_title: string | null
          movie_year: number | null
          poster_url: string | null
          recommendation_reason: string | null
          recommended_at: string | null
          source: string | null
          tmdb_movie_id: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          movie_director?: string | null
          movie_genre?: string | null
          movie_synopsis?: string | null
          movie_title?: string | null
          movie_year?: number | null
          poster_url?: string | null
          recommendation_reason?: string | null
          recommended_at?: string | null
          source?: string | null
          tmdb_movie_id: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          movie_director?: string | null
          movie_genre?: string | null
          movie_synopsis?: string | null
          movie_title?: string | null
          movie_year?: number | null
          poster_url?: string | null
          recommendation_reason?: string | null
          recommended_at?: string | null
          source?: string | null
          tmdb_movie_id?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      check_rate_limit: {
        Args: {
          ip_action_key: string
          max_reqs: number
          window_interval: string
        }
        Returns: Json
      }
      claim_daily_pick_set: {
        Args: { p_date: string; p_user_id: string }
        Returns: string
      }
      claim_night_choices: { Args: { p_secret: string }; Returns: number }
      enqueue_user_movies: {
        Args: { p_movies: Json; p_user_id: string }
        Returns: number
      }
      fill_movie_night_cards: {
        Args: {
          p_count: number
          p_guest: string
          p_host: string
          p_night_id: string
        }
        Returns: number
      }
      fill_queue_from_pool: {
        Args: {
          p_count: number
          p_genres?: string[]
          p_min_vote?: number
          p_user_id: string
          p_year_from?: number
          p_year_to?: number
        }
        Returns: number
      }
      forget_movie: {
        Args: { p_op_id: string; p_tmdb_movie_id: number }
        Returns: string
      }
      get_library: {
        Args: {
          p_before_at?: string
          p_before_id?: number
          p_limit?: number
          p_list: string
          p_search?: string
        }
        Returns: {
          director: string
          genre: string
          poster_url: string
          rating: Database["public"]["Enums"]["swipe_action"]
          score: number
          sort_at: string
          synopsis: string
          title: string
          tmdb_movie_id: number
          year: number
        }[]
      }
      get_library_counts: {
        Args: never
        Returns: {
          loved: number
          seen: number
          want: number
        }[]
      }
      get_taste_entries: { Args: never; Returns: Json }
      import_trial_action: {
        Args: {
          p_action: Database["public"]["Enums"]["swipe_action"]
          p_op_id: string
          p_score?: number
          p_tmdb_movie_id: number
        }
        Returns: string
      }
      match_candidates: {
        Args: { p_count?: number; p_query: string; p_user_id: string }
        Returns: {
          director: string
          genre: string
          poster_url: string
          similarity: number
          synopsis: string
          title: string
          tmdb_movie_id: number
          year: number
        }[]
      }
      matches_movie_filters: {
        Args: { p_genre: string; p_rating: string; p_user: string }
        Returns: boolean
      }
      night_step: {
        Args: {
          p_account?: string
          p_code: string
          p_command: string
          p_guest_hash?: string
          p_input?: Json
        }
        Returns: Json
      }
      rebuild_movie_pool: { Args: { p_tmdb_ids: number[] }; Returns: number }
      record_card_action: {
        Args: {
          p_action: Database["public"]["Enums"]["swipe_action"]
          p_op_id: string
          p_score?: number
          p_tmdb_movie_id: number
        }
        Returns: string
      }
      record_swipe_event: {
        Args: {
          p_action: Database["public"]["Enums"]["swipe_action"]
          p_movie_director?: string
          p_movie_genre?: string
          p_movie_synopsis?: string
          p_movie_title?: string
          p_movie_year?: number
          p_poster_url?: string
          p_recommendation_reason?: string
          p_source?: string
          p_tmdb_movie_id: number
        }
        Returns: boolean
      }
      release_daily_pick_set: {
        Args: { p_date: string; p_user_id: string }
        Returns: undefined
      }
      resolve_movie_night: {
        Args: { p_night_id: string; p_tmdb_id: number }
        Returns: number
      }
      save_daily_picks: {
        Args: { p_date: string; p_picks: Json; p_user_id: string }
        Returns: boolean
      }
      undo_card_action: { Args: { p_op_id: string }; Returns: string }
    }
    Enums: {
      swipe_action:
        | "unwatched"
        | "watched"
        | "loved"
        | "disliked"
        | "want_to_watch"
        | "not_interested"
        | "meh"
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
      swipe_action: [
        "unwatched",
        "watched",
        "loved",
        "disliked",
        "want_to_watch",
        "not_interested",
        "meh",
      ],
    },
  },
} as const

