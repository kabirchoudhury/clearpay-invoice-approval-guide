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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string
          actor: string
          at: string
          detail: string | null
          id: string
          run_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor: string
          at?: string
          detail?: string | null
          id?: string
          run_id?: string | null
        }
        Update: {
          action?: string
          actor?: string
          at?: string
          detail?: string | null
          id?: string
          run_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "invoice_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_rates: {
        Row: {
          charge_type: string | null
          free_time: string | null
          id: number
          rate: string | null
          rule: string | null
          uom: string | null
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          charge_type?: string | null
          free_time?: string | null
          id?: number
          rate?: string | null
          rule?: string | null
          uom?: string | null
          vendor_id?: string | null
        }
        Update: {
          charge_type?: string | null
          free_time?: string | null
          id?: number
          rate?: string | null
          rule?: string | null
          uom?: string | null
          vendor_id?: string | null
        }
        Relationships: []
      }
      invoice_history: {
        Row: {
          id: number
          invoice_date: string | null
          invoice_number: string | null
          invoice_total: number | null
          paid_date: string | null
          po_number: string | null
          status: string | null
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: number
          invoice_date?: string | null
          invoice_number?: string | null
          invoice_total?: number | null
          paid_date?: string | null
          po_number?: string | null
          status?: string | null
          vendor_id?: string | null
        }
        Update: {
          id?: number
          invoice_date?: string | null
          invoice_number?: string | null
          invoice_total?: number | null
          paid_date?: string | null
          po_number?: string | null
          status?: string | null
          vendor_id?: string | null
        }
        Relationships: []
      }
      invoice_runs: {
        Row: {
          approved_amount: number | null
          assigned_queue: string | null
          checks: Json | null
          confidence_overall: number | null
          created_at: string
          current_stage: number
          decision: string | null
          decision_label: string | null
          extraction: Json | null
          file_name: string
          file_path: string
          id: string
          invoice_number: string | null
          invoice_total: number | null
          is_scanned: boolean
          next_action: string | null
          po_number: string | null
          processing_ms: number | null
          reasoning: string | null
          reviewed_at: string | null
          reviewer_action: string | null
          reviewer_note: string | null
          status: string
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved_amount?: number | null
          assigned_queue?: string | null
          checks?: Json | null
          confidence_overall?: number | null
          created_at?: string
          current_stage?: number
          decision?: string | null
          decision_label?: string | null
          extraction?: Json | null
          file_name: string
          file_path: string
          id?: string
          invoice_number?: string | null
          invoice_total?: number | null
          is_scanned?: boolean
          next_action?: string | null
          po_number?: string | null
          processing_ms?: number | null
          reasoning?: string | null
          reviewed_at?: string | null
          reviewer_action?: string | null
          reviewer_note?: string | null
          status?: string
          vendor_id?: string | null
        }
        Update: {
          approved_amount?: number | null
          assigned_queue?: string | null
          checks?: Json | null
          confidence_overall?: number | null
          created_at?: string
          current_stage?: number
          decision?: string | null
          decision_label?: string | null
          extraction?: Json | null
          file_name?: string
          file_path?: string
          id?: string
          invoice_number?: string | null
          invoice_total?: number | null
          is_scanned?: boolean
          next_action?: string | null
          po_number?: string | null
          processing_ms?: number | null
          reasoning?: string | null
          reviewed_at?: string | null
          reviewer_action?: string | null
          reviewer_note?: string | null
          status?: string
          vendor_id?: string | null
        }
        Relationships: []
      }
      po_headers: {
        Row: {
          currency: string | null
          description: string | null
          invoiced_to_date: number | null
          po_date: string | null
          po_number: string
          po_total: number | null
          remaining_balance: number | null
          requester: string | null
          status: string | null
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          currency?: string | null
          description?: string | null
          invoiced_to_date?: number | null
          po_date?: string | null
          po_number: string
          po_total?: number | null
          remaining_balance?: number | null
          requester?: string | null
          status?: string | null
          vendor_id?: string | null
        }
        Update: {
          currency?: string | null
          description?: string | null
          invoiced_to_date?: number | null
          po_date?: string | null
          po_number?: string
          po_total?: number | null
          remaining_balance?: number | null
          requester?: string | null
          status?: string | null
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "po_headers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["vendor_id"]
          },
        ]
      }
      po_lines: {
        Row: {
          charge_type: string | null
          description: string | null
          id: number
          line_amount: number | null
          line_no: number | null
          po_number: string | null
          qty: number | null
          unit_price: number | null
          uom: string | null
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          charge_type?: string | null
          description?: string | null
          id?: number
          line_amount?: number | null
          line_no?: number | null
          po_number?: string | null
          qty?: number | null
          unit_price?: number | null
          uom?: string | null
          vendor_id?: string | null
        }
        Update: {
          charge_type?: string | null
          description?: string | null
          id?: number
          line_amount?: number | null
          line_no?: number | null
          po_number?: string | null
          qty?: number | null
          unit_price?: number | null
          uom?: string | null
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "po_lines_po_number_fkey"
            columns: ["po_number"]
            isOneToOne: false
            referencedRelation: "po_headers"
            referencedColumns: ["po_number"]
          },
        ]
      }
      run_stages: {
        Row: {
          details: Json | null
          finished_at: string | null
          id: string
          run_id: string
          stage_name: string
          stage_no: number
          started_at: string | null
          status: string
          summary: string | null
        }
        ComputedFields: never
        Insert: {
          details?: Json | null
          finished_at?: string | null
          id?: string
          run_id: string
          stage_name: string
          stage_no: number
          started_at?: string | null
          status?: string
          summary?: string | null
        }
        Update: {
          details?: Json | null
          finished_at?: string | null
          id?: string
          run_id?: string
          stage_name?: string
          stage_no?: number
          started_at?: string | null
          status?: string
          summary?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "run_stages_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "invoice_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          key: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      vendors: {
        Row: {
          aliases: string | null
          branch: string | null
          category: string | null
          payment_terms: string | null
          phone_on_file: string | null
          remit_to_bank: string | null
          status: string | null
          tax_id: string | null
          vendor_id: string
          vendor_name: string
        }
        ComputedFields: never
        Insert: {
          aliases?: string | null
          branch?: string | null
          category?: string | null
          payment_terms?: string | null
          phone_on_file?: string | null
          remit_to_bank?: string | null
          status?: string | null
          tax_id?: string | null
          vendor_id: string
          vendor_name: string
        }
        Update: {
          aliases?: string | null
          branch?: string | null
          category?: string | null
          payment_terms?: string | null
          phone_on_file?: string | null
          remit_to_bank?: string | null
          status?: string | null
          tax_id?: string | null
          vendor_id?: string
          vendor_name?: string
        }
        Relationships: []
      }
    }
    Views: {
      run_decision_counts: {
        Row: {
          decision: string | null
          runs: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      run_kpis: {
        Row: {
          auto_approved: number | null
          avg_processing_ms: number | null
          open_exceptions: number | null
          processed: number | null
          value_held: number | null
          value_processed: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      record_demo_review: {
        Args: {
          p_action: string
          p_amount: number
          p_note: string
          p_reviewer: string
          p_run: string
        }
        Returns: undefined
      }
      reset_demo_runs: { Args: { p_before: string }; Returns: undefined }
      route_demo_manual: { Args: { p_run: string }; Returns: undefined }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
